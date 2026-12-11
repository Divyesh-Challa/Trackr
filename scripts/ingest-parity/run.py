"""Parity check between the Python ingest and its TypeScript port, on recorded fixtures.

    python scripts/ingest-parity/run.py [--examples N] [--keep DIR]

Runs py_entry.py and ts_entry.ts (needs deno), then compares field by field:
  * every normalized job record, matched by job_url_canonical
  * sweeps over every raw title, location, URL, description and pay text, plus synthetic
    French and edge-case samples in fixtures/synthetic.json

With --stored FILE (a JSON list of hosted `jobs` rows: key, title, job_url, locations, description_md),
both ingests also re-parse every stored posting and the `stored.*` fields are compared.

Pass mark: 100% on keys and student classification, at least 99.5% on every other field.
Exits 1 when a field falls below it.
"""

import argparse
import json
import os
import subprocess
import sys
import tempfile
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
STRICT = {"keys.records", "keys.urls", "titles.is_student", "titles.is_new_grad", "titles.is_tracked",
          "stored.is_student", "stored.is_new_grad", "stored.is_tracked", "stored.key"}
STORED = ["is_student", "is_new_grad", "is_tracked", "job_type", "disciplines", "title_terms", "key", "locations",
          "pay", "requirements", "description_terms"]
BAR = 0.995


def run(cmd: list[str], out: Path) -> dict:
    with out.open("w") as fh:
        res = subprocess.run(cmd, stdout=fh, stderr=subprocess.PIPE, text=True, cwd=HERE.parents[1])
    if res.returncode:
        sys.exit(f"{' '.join(cmd)} failed:\n{res.stderr[-2000:]}")
    return json.loads(out.read_text())


def same(a, b) -> bool:
    if isinstance(a, bool) or isinstance(b, bool):
        return a is b
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return float(a) == float(b)
    if isinstance(a, dict) and isinstance(b, dict):
        return a.keys() == b.keys() and all(same(a[k], b[k]) for k in a)
    if isinstance(a, list) and isinstance(b, list):
        return len(a) == len(b) and all(same(x, y) for x, y in zip(a, b))
    return a == b


class Tally:
    def __init__(self, examples: int):
        self.total: dict[str, int] = defaultdict(int)
        self.bad: dict[str, int] = defaultdict(int)
        self.samples: dict[str, list] = defaultdict(list)
        self.examples = examples

    def check(self, field: str, a, b, ctx) -> None:
        self.total[field] += 1
        if not same(a, b):
            self.bad[field] += 1
            if len(self.samples[field]) < self.examples:
                self.samples[field].append((ctx, a, b))


def clip(v, n=160) -> str:
    s = json.dumps(v, ensure_ascii=False)
    return s if len(s) <= n else s[:n] + "..."


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--examples", type=int, default=3)
    ap.add_argument("--keep", help="write the two raw outputs into this directory")
    ap.add_argument("--stored", help="JSON list of stored jobs rows to re-parse with both ingests")
    args = ap.parse_args()
    if args.stored:
        os.environ["PARITY_STORED"] = str(Path(args.stored).resolve())

    tmp = Path(args.keep) if args.keep else Path(tempfile.mkdtemp())
    tmp.mkdir(parents=True, exist_ok=True)
    py = run([sys.executable, str(HERE / "py_entry.py")], tmp / "py.json")
    ts = run(["deno", "run", "--allow-read", "--allow-env=PARITY_STORED", str(HERE / "ts_entry.ts")], tmp / "ts.json")

    t = Tally(args.examples)

    # Records, matched by key.
    pr = {r["job_url_canonical"]: r for r in py["records"]}
    tr = {r["job_url_canonical"]: r for r in ts["records"]}
    for key in sorted(pr.keys() | tr.keys()):
        t.total["keys.records"] += 1
        if key not in pr or key not in tr:
            t.bad["keys.records"] += 1
            if len(t.samples["keys.records"]) < args.examples:
                t.samples["keys.records"].append((key, "py" if key in pr else None, "ts" if key in tr else None))
            continue
        for f in sorted(pr[key].keys() | tr[key].keys()):
            t.check(f"record.{f}", pr[key].get(f), tr[key].get(f), key)
    t.check("keys.closed", py["closed_keys"], ts["closed_keys"], "closed_keys")
    t.check("raw postings", py["postings"], ts["postings"], "count")

    s_py, s_ts = py["sweeps"], ts["sweeps"]
    names = ["is_student", "is_new_grad", "is_tracked", "job_type", "disciplines", "terms"]
    for a, b in zip(s_py["titles"], s_ts["titles"]):
        for i, n in enumerate(names, 1):
            t.check(f"titles.{n}", a[i], b[i], a[0])
    for a, b in zip(s_py["locations"], s_ts["locations"]):
        t.check("locations", a[1], b[1], a[0])
        t.check("locations.hint_ca", a[2], b[2], a[0])
    for a, b in zip(s_py["urls"], s_ts["urls"]):
        t.check("keys.urls", a[2], b[2], a[0])
        t.check("urls.clean_url", a[1], b[1], a[0])
        t.check("urls.domain", a[3], b[3], a[0])
    for a, b in zip(s_py["markdown"], s_ts["markdown"]):
        t.check("markdown", a[1], b[1], a[0][:80])
    for a, b in zip(s_py["pay"], s_ts["pay"]):
        t.check("pay", a[1], b[1], a[0][:80])
    for a, b in zip(s_py["requirements"], s_ts["requirements"]):
        t.check("requirements", a[1], b[1], a[0][:80])
    for a, b in zip(s_py.get("stored", []), s_ts.get("stored", [])):
        for i, n in enumerate(STORED, 1):
            t.check(f"stored.{n}", a[i], b[i], a[0])
    for sweep in s_py:
        t.check(f"sweep size {sweep}", len(s_py[sweep]), len(s_ts[sweep]), sweep)

    print(f"records: python {len(pr)}, typescript {len(tr)}, raw postings {py['postings']}")
    print(f"{'field':34} {'checked':>8} {'diffs':>6} {'match':>8}")
    failed = []
    for field in sorted(t.total):
        n, bad = t.total[field], t.bad[field]
        ratio = (n - bad) / n
        need = 1.0 if field in STRICT else BAR
        flag = "" if ratio >= need else "  FAIL"
        if flag:
            failed.append(field)
        print(f"{field:34} {n:8d} {bad:6d} {ratio * 100:7.2f}%{flag}")
    for field in sorted(t.samples):
        print(f"\n{field}: examples")
        for ctx, a, b in t.samples[field]:
            print(f"  {clip(ctx, 100)}\n    python: {clip(a)}\n    ts:     {clip(b)}")
    print("\nPASS" if not failed else f"\nFAIL: {', '.join(failed)}")
    return 1 if failed else 0


sys.exit(main())
