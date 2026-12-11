"""URL identity, description cleanup, and stated-pay parsing."""

from __future__ import annotations

import html
import re
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from markdownify import markdownify

from .models import Salary

TRACKING_PARAMS = re.compile(
    r"^(utm_.*|ref|referrer|source|src|gh_src|lever-origin|lever-source.*|"
    r"trk|trackingid|refid|mode|iis|iisn|ccuid|jobpipeline)$",
    re.I,
)
UUID = r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"

# Employer career sites hosted on Eightfold: custom domain -> (Eightfold host, domain param).
EIGHTFOLD_DOMAINS = {"careers.qualcomm.com": ("qualcomm.eightfold.ai", "qualcomm.com")}


def clean_url(url: str) -> str:
    """The posting URL without tracking parameters (what we link users to)."""
    parts = urlsplit(url.strip())
    query = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True)
             if not TRACKING_PARAMS.match(k)]
    return urlunsplit((parts.scheme or "https", parts.netloc, parts.path, urlencode(query), ""))


# Career sites whose URLs get a posting-id key. Only these hosts: other sites share the path shape
# but were keyed by host and path, and re-keying them would duplicate their stored postings. Keep in
# step with ingest/employer_sources.yaml and supabase/functions/_shared/ingest/normalize.ts.
SUCCESSFACTORS_HOSTS = {
    "jobs.scotiabank.com", "jobs.rogers.com", "careers.bankofcanada.ca", "jobs.hydroone.com", "jobs.opg.com",
}
PHENOM_HOSTS = {"jobs.bell.ca", "careers.opentext.com", "careers.aircanada.com"}


def canonical_key(url: str) -> str:
    """A stable identity for a posting, shared by every source that links to it.

    ATS job ids are globally unique, so "greenhouse:123" matches whether the link is to
    boards.greenhouse.io, job-boards.greenhouse.io, or a company page with ?gh_jid=123.
    """
    parts = urlsplit(url.strip())
    host = parts.netloc.lower().removeprefix("www.")
    path = parts.path.rstrip("/")
    query = dict(parse_qsl(parts.query))

    if "gh_jid" in query:
        return f"greenhouse:{query['gh_jid']}"
    if host.endswith("greenhouse.io") and (m := re.search(r"/jobs/(\d+)", path)):
        return f"greenhouse:{m.group(1)}"
    if host.endswith("lever.co") and (m := re.search(rf"/({UUID})", path, re.I)):
        return f"lever:{m.group(1).lower()}"
    if host.endswith("ashbyhq.com") and (m := re.search(rf"/({UUID})", path, re.I)):
        return f"ashby:{m.group(1).lower()}"
    if host.endswith("workable.com") and (m := re.search(r"/j/([0-9A-Z]+)", path, re.I)):
        return f"workable:{m.group(1).upper()}"
    if host.endswith("smartrecruiters.com") and (m := re.search(r"/(\d{6,})", path)):
        return f"smartrecruiters:{m.group(1)}"
    # Eightfold position ids are 12-digit and global, so qualcomm.eightfold.ai and its
    # custom domain careers.qualcomm.com resolve to the same posting.
    if (host.endswith("eightfold.ai") or host in EIGHTFOLD_DOMAINS) and (m := re.search(r"/careers/job/(\d{12})$", path)):
        return f"eightfold:{m.group(1)}"
    if host.endswith("myworkdayjobs.com") and (m := re.search(r"_([A-Za-z0-9-]+)$", path)):
        tenant = host.split(".")[0]
        return f"workday:{tenant}:{m.group(1).lower()}"
    if host.endswith("myworkdaysite.com") and (
        m := re.search(r"^/(?:[a-z]{2}-[A-Z]{2}/)?recruiting/([^/]+)/[^/]+/job/.*_([A-Za-z0-9-]+)$", path)
    ):
        return f"workday:{m.group(1).lower()}:{m.group(2).lower()}"
    # SuccessFactors career sites (Scotiabank, Rogers...): /job/{City-Title-PROV}/{numeric id} (some employers add a sub-site prefix such as /MD); the id is stable, the slug is not.
    if host in SUCCESSFACTORS_HOSTS and (m := re.search(r"^(?:/[A-Za-z0-9_-]+)?/job/[^/]+/(\d{6,})$", path)):
        return f"successfactors:{host}:{m.group(1)}"
    # Phenom career sites (Bell, Air Canada...): /{country}/{lang}/job/{JOBSEQ}/{title slug}.
    if host in PHENOM_HOSTS and (m := re.search(r"^/[a-z]{2}/[a-z]{2}/job/([A-Za-z0-9]+)(?:/[^/]*)?$", path)):
        return f"phenom:{host}:{m.group(1).upper()}"
    if host.endswith("recruitee.com") and (m := re.search(r"/o/([^/]+)", path)):
        return f"recruitee:{host.split('.')[0]}:{m.group(1).lower()}"

    kept = sorted((k, v) for k, v in query.items() if not TRACKING_PARAMS.match(k))
    path = re.sub(r"/(apply|application)$", "", path, flags=re.I)
    return f"{host}{path}" + (f"?{urlencode(kept)}" if kept else "")


# Hosts that serve many companies' job boards, so they say nothing about the employer.
SHARED_HOSTS = (
    "greenhouse.io", "lever.co", "ashbyhq.com", "smartrecruiters.com", "workable.com", "recruitee.com",
    "eightfold.ai", "myworkdaysite.com", "icims.com", "bamboohr.com", "avature.net", "rippling.com", "careerpuck.com",
    "jobvite.com", "taleo.net", "successfactors.com", "oraclecloud.com", "breezy.hr", "linkedin.com",
    "indeed.com", "github.com", "forms.gle", "notion.site", "wellfound.com",
)
# Second-level labels under a country code (careers.example.co.uk -> example.co.uk).
_SLD = {"co", "com", "org", "net", "gc", "on", "qc", "bc", "ab"}


def domain_from_url(url: str | None) -> str | None:
    """The employer's own domain from an apply link, for its logo: careers.qualcomm.com ->
    qualcomm.com, rbc.wd3.myworkdayjobs.com -> rbc.com. None for shared job-board hosts."""
    if not url:
        return None
    host = urlsplit(url).netloc.lower().split(":")[0].removeprefix("www.")
    if not host or "." not in host:
        return None
    if host.endswith(".myworkdayjobs.com"):
        return f"{host.split('.')[0]}.com"  # Workday tenants are named after the company
    if any(host == h or host.endswith("." + h) for h in SHARED_HOSTS):
        return None
    labels = host.split(".")
    keep = 3 if len(labels) >= 3 and len(labels[-1]) == 2 and labels[-2] in _SLD else 2
    return ".".join(labels[-keep:])


def fill_company_domains(records: list[dict]) -> None:
    """Give every posting from a company the domain any of its postings revealed."""
    known: dict[str, str] = {}
    for r in records:
        if r["company_domain"]:
            known.setdefault(r["company_name"].lower(), r["company_domain"])
    for r in records:
        r["company_domain"] = r["company_domain"] or known.get(r["company_name"].lower())


def html_to_markdown(raw: str | None, max_len: int = 30_000) -> str | None:
    if not raw or not raw.strip():
        return None
    # Greenhouse returns entity-escaped HTML ("&lt;p&gt;").
    if "&lt;" in raw and "<" not in raw:
        raw = html.unescape(raw)
    md = markdownify(raw, heading_style="ATX", bullets="-", strip=["img", "script", "style", "iframe"])
    md = re.sub(r"\n\s*\n\s*\n+", "\n\n", md).replace(" ", " ").strip()
    if len(md) < 40:
        return None
    return md[:max_len]


AMOUNT = r"(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s*(k|K)?"
PAY_RANGE = re.compile(
    rf"(?P<cur1>CA\$|C\$|US\$|\$)\s?{AMOUNT}\s*(?P<code1>CAD|USD)?\s*(?:-|–|—|to)\s*"
    rf"(?:CA\$|C\$|US\$|\$)?\s?(?P<max>\d{{1,3}}(?:,\d{{3}})+(?:\.\d{{1,2}})?|\d+(?:\.\d{{1,2}})?)\s*(?P<k2>k|K)?\s*"
    r"(?P<code2>CAD|USD)?\s*(?:per\s*/?|/|an|a)?\s*"
    r"(?:(?P<period>hourly|hour|hr|yearly|year|yr|annum|annually|monthly|month|mo)\b)?",
    re.I,
)
PERIODS = {"hour": "hour", "hourly": "hour", "hr": "hour", "year": "year", "yearly": "year", "yr": "year",
           "annum": "year", "annually": "year", "month": "month", "monthly": "month", "mo": "month"}
SANE = {"hour": (14, 200), "month": (2_000, 25_000), "year": (25_000, 400_000)}
# With no period written, a range counts only right after words like these ("Pay range: $54,600 - $103,350").
PAY_HINT = re.compile(r"\b(pay|salary|compensation|wage|rate|remuneration|stipend)", re.I)


def _num(value: str, k: str | None) -> float:
    n = float(value.replace(",", ""))
    return n * 1000 if k else n


def parse_stated_pay(text: str | None) -> Salary | None:
    """Pay range written in the posting, e.g. "$28 - $35 CAD per hour". Never guesses."""
    if not text:
        return None
    for m in PAY_RANGE.finditer(text):
        lo = _num(m.group(2), m.group(3))
        hi = _num(m.group("max"), m.group("k2") or m.group(3))
        if m.group("period"):
            period = PERIODS[m.group("period").lower()]
        elif PAY_HINT.search(text, max(0, m.start() - 120), m.start()):
            # Hourly and yearly ranges don't overlap, so the size says which; monthly is never inferred.
            period = next((p for p in ("hour", "year") if SANE[p][0] <= lo <= hi <= SANE[p][1]), None)
            if not period:
                continue
        else:
            continue
        bounds = SANE[period]
        if not (bounds[0] <= lo <= hi <= bounds[1]):
            continue
        trailing = text[m.end():m.end() + 8].upper()
        is_usd = "US" in m.group("cur1").upper() or "USD" in (
            (m.group("code1") or "") + (m.group("code2") or "") + trailing
        ).upper()
        return Salary(round(lo), round(hi), "USD" if is_usd else "CAD", period)
    return None
