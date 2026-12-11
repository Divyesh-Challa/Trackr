"""Run the Python ingest over the recorded fixtures and print the result as JSON.

    python scripts/ingest-parity/py_entry.py

The fetchers, list parsers and normalize() run unchanged against a client that serves the
recorded responses. The TypeScript twin is ts_entry.ts; run.py diffs the two outputs.
"""

import asyncio
import json
import os
import sys
from datetime import date
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))

from ingest.boards import company_key, known_domains, known_sizes, size_from_openings  # noqa: E402
from ingest.classify import (  # noqa: E402
    disciplines, extract_terms, is_new_grad_role, is_student_role, is_tracked_role, job_type, requirements,
)
from ingest.http import NotFound  # noqa: E402
from ingest.locations import parse_locations  # noqa: E402
from ingest.models import Board  # noqa: E402
from ingest.normalize import (  # noqa: E402
    canonical_key, clean_url, domain_from_url, html_to_markdown, parse_stated_pay,
)
from ingest.pipeline import normalize, to_record  # noqa: E402
from ingest.sources.ats import FETCHERS, smartrecruiters_detail  # noqa: E402
from ingest.sources.lists import LISTS, fetch_list  # noqa: E402

FIX = HERE / "fixtures"
TODAY = date(2026, 12, 10)


def fixture_key(url, params=None):
    if not params:
        return url
    return url + "?" + "&".join(sorted(f"{k}={v}" for k, v in params.items()))


class FixtureClient:
    def __init__(self, responses):
        self.responses = responses

    def _lookup(self, url, params):
        key = fixture_key(url, params)
        if key not in self.responses:
            raise NotFound(key)
        return self.responses[key]

    async def get_json(self, url, params=None, **_):
        return self._lookup(url, params)

    async def get_text(self, url, params=None, **_):
        return str(self._lookup(url, params))

    async def resolve(self, url):
        return url


def loc_rows(locs):
    return [[x.city, x.province, x.remote, x.hybrid] for x in locs]


def salary_row(s):
    return None if s is None else {"min": s.min, "max": s.max, "currency": s.currency, "period": s.period}


async def main():
    postings = []
    for path in sorted((FIX / "ats").iterdir()):
        fx = json.loads(path.read_text())
        board = Board(**fx["board"])
        client = FixtureClient(fx["responses"])
        found = await FETCHERS[board.ats](client, board)
        if board.size is None:
            size = size_from_openings(board, len(found))
            for p in found:
                p.company_size = size
        detailed = [p for p in found if p.detail_ref and to_record(_copy(p), TODAY)]
        await asyncio.gather(*(smartrecruiters_detail(client, p) for p in detailed), return_exceptions=True)
        postings += found

    responses = {}
    for src in LISTS:
        text = (FIX / "lists" / (f"{src.name}.json" if src.format == "simplify-json" else f"{src.name}.md.txt")).read_text()
        responses[src.url] = json.loads(text) if src.format == "simplify-json" else text
    client = FixtureClient(responses)
    for src in LISTS:
        postings += await fetch_list(client, src)

    sizes, domains = known_sizes(), known_domains()
    for p in postings:
        p.company_size = sizes.get(company_key(p.company_name), p.company_size)
        p.company_domain = p.company_domain or domains.get(company_key(p.company_name))

    out = normalize(postings, TODAY)
    records = sorted(out.records, key=lambda r: r["job_url_canonical"])

    synthetic = json.loads((FIX / "synthetic.json").read_text())
    titles = list(dict.fromkeys([p.title for p in postings] + synthetic["titles"]))
    locs = list(dict.fromkeys([l for p in postings for l in p.locations] + synthetic["locations"]))
    htmls = list(dict.fromkeys([p.description_html for p in postings if p.description_html] + synthetic["html"]))
    urls = list(dict.fromkeys([p.job_url for p in postings] + synthetic["urls"]))
    mds = [html_to_markdown(h) or "" for h in htmls]

    sweeps = {
        "titles": [[t, is_student_role(t), is_new_grad_role(t), is_tracked_role(t), job_type(t), disciplines(t),
                    extract_terms(t)] for t in titles],
        "locations": [[l, loc_rows(parse_locations([l])), loc_rows(parse_locations([l], "CA"))] for l in locs],
        "urls": [[u, clean_url(u), canonical_key(u), domain_from_url(u)] for u in urls],
        "markdown": [[h, html_to_markdown(h)] for h in htmls],
        "pay": [[t, salary_row(parse_stated_pay(t))] for t in synthetic["pay"] + mds],
        "requirements": [[h, requirements(m)] for h, m in zip(htmls, mds)],
    }
    # Stored postings (PARITY_STORED: a JSON list of jobs rows) re-parsed from their title, URL, places
    # and description_md. Locations come back formatted ("Toronto, ON"), so they parse as places again.
    if os.environ.get("PARITY_STORED"):
        rows = json.loads(Path(os.environ["PARITY_STORED"]).read_text())
        sweeps["stored"] = [[
            r["key"], is_student_role(r["title"]), is_new_grad_role(r["title"]), is_tracked_role(r["title"]),
            job_type(r["title"], r["description_md"] or ""), disciplines(r["title"]), extract_terms(r["title"]),
            canonical_key(r["job_url"]), loc_rows(parse_locations(r["locations"] or [])),
            salary_row(parse_stated_pay(r["description_md"])), requirements(r["description_md"] or ""),
            extract_terms((r["description_md"] or "")[:4000]),
        ] for r in rows]
    print(json.dumps({"postings": len(postings), "closed_keys": sorted(out.closed_keys), "records": records,
                      "sweeps": sweeps}))


def _copy(p):
    from dataclasses import replace
    return replace(p)


asyncio.run(main())
