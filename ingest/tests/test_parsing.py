from datetime import date, datetime, timezone

import pytest

from ingest.boards import board_from_url
from ingest.classify import (
    disciplines, extract_terms, is_new_grad_role, is_student_role, job_type, requirements, upcoming_terms,
)
from ingest.locations import parse_locations, work_model
from ingest.models import RawPosting
from ingest.normalize import canonical_key, clean_url, domain_from_url, html_to_markdown, parse_stated_pay
from ingest.pipeline import normalize
from ingest.sources.lists import parse_markdown_table, parse_simplify

TODAY = date(2026, 10, 27)


# --- locations -------------------------------------------------------------

@pytest.mark.parametrize("raw, city, province", [
    ("Toronto, ON, Canada", "Toronto", "ON"),
    ("Kanata, Ottawa, ON, Canada", "Kanata", "ON"),
    ("Vancouver, British Columbia", "Vancouver", "BC"),
    ("Montréal, QC", "Montréal", "QC"),
    ("Waterloo, ON", "Waterloo", "ON"),
    ("Calgary", "Calgary", "AB"),
    ("Toronto, ON, CAN", "Toronto", "ON"),
])
def test_canadian_locations(raw, city, province):
    [loc] = parse_locations([raw])
    assert (loc.city, loc.province) == (city, province)


@pytest.mark.parametrize("raw", [
    "Vancouver, WA", "London, UK", "Cambridge, MA", "Waterloo, IA", "Remote in USA",
    "San Francisco, CA", "Remote", "Hamilton", "Ottawa, IL",
])
def test_non_canadian_locations(raw):
    assert parse_locations([raw]) == []


def test_remote_canada_and_hints():
    [loc] = parse_locations(["Remote in Canada"])
    assert loc.remote and loc.province is None
    assert parse_locations(["Remote"], country_hint="CA")[0].remote
    assert work_model(parse_locations(["Remote in Canada"])) == "remote"


def test_multi_location_keeps_only_canada():
    locs = parse_locations(["Toronto, ON; San Francisco, CA; Vancouver, BC"])
    assert [l.city for l in locs] == ["Toronto", "Vancouver"]


# --- classification --------------------------------------------------------

@pytest.mark.parametrize("title", [
    "Software Engineer Intern (Summer 2027)", "Co-op Winter 2027 - Software Engineering",
    "Product Manager Intern", "Internal Audit Intern", "Stagiaire en développement logiciel",
    "Data Science Co-op Student", "Firmware Engineer Intern/Co-op",
])
def test_student_roles(title):
    assert is_student_role(title)


@pytest.mark.parametrize("title", [
    "Senior Software Engineer", "Internal Tools Engineer", "University Recruiter",
    "Student Success Manager", "Early Stage Investor", "Staff Engineer, Intern Program",
    "International Sales Lead",
])
def test_not_student_roles(title):
    assert not is_student_role(title)


@pytest.mark.parametrize("title", [
    "Software Engineer, New Grad (2027)", "Junior Software Developer", "Entry-Level Data Analyst",
    "University Graduate - Hardware Engineer", "Early Career Software Engineer",
])
def test_new_grad_roles(title):
    assert is_new_grad_role(title) and not is_student_role(title)
    assert job_type(title) == "new_grad"


@pytest.mark.parametrize("title", [
    "Software Engineer", "Senior Engineer, New Grad Program", "Graduate Program Manager",
    "Early Career Recruiter", "Junior Team Lead",
])
def test_not_new_grad_roles(title):
    assert not is_new_grad_role(title)


def test_terms_from_title_and_months():
    assert extract_terms("SWE Intern (Summer 2027)") == ["S2027"]
    assert extract_terms("Co-op - Winter/Summer 2027") == ["S2027"]  # only "Summer 2027" is explicit
    assert extract_terms("IT Intern (January 2027) (4 months)") == ["W2027"]
    assert extract_terms("Starting September 2027") == ["F2027"]
    assert extract_terms("Stage - Été 2027") == ["S2027"]
    assert extract_terms("Spring 2027 Intern") == ["S2027"]


def test_upcoming_terms_drop_started_ones():
    assert upcoming_terms(["F2026", "W2027", "S2027"], TODAY) == ["W2027", "S2027"]


def test_job_type_and_disciplines():
    assert job_type("Software Developer Co-op") == "coop"
    assert job_type("SWE Intern") == "internship"
    assert disciplines("Firmware Engineer Intern") == ["hardware"]
    assert "data_ml" in disciplines("Machine Learning Intern")
    assert disciplines("Something Intern", "Software") == ["software"]
    assert disciplines("Intern") == ["other"]


# Live feed titles that the bare words "engineering intern" or "development" used to tag as
# software, so the Software filter, role pages and reports showed civil and business roles.
@pytest.mark.parametrize("title, expected", [
    ("Water Engineering Intern", ["other"]),
    ("Transportation Engineering Intern", ["other"]),
    ("Engineering Intern - Environment", ["other"]),
    ("Civil Engineering Intern", ["mechanical"]),
    ("Electrical Engineering Intern", ["hardware"]),
    ("Hardware Development Intern", ["hardware"]),
    ("Business Development Intern", ["business"]),
    ("Data Engineering Intern", ["data_ml"]),
    ("Software Engineering Intern", ["software"]),
    ("Compiler Engineering Intern", ["software"]),
    ("Linux Engineering Intern", ["software"]),
    ("AI/Machine Learning Intern - Interim Engineering Intern - SW", ["data_ml", "software"]),
])
def test_software_needs_a_software_word(title, expected):
    assert disciplines(title) == expected


@pytest.mark.parametrize("text, citizen, clearance, gpa", [
    ("Applicants must be Canadian citizens.", True, False, None),
    ("Open to Canadian citizens or permanent residents only.", True, False, None),
    ("Canadian citizens or permanent residents only", True, False, None),
    ("You must obtain Enhanced Reliability Status.", False, True, None),
    ("Ability to obtain a Secret security clearance", False, True, None),
    ("Minimum cumulative GPA of 3.0 required.", False, False, 3.0),
    ("3.3/4.0 GPA or higher", False, False, 3.3),
    ("Minimum GPA of 75 percent", False, False, None),
    ("We value citizenship in our community. Our average GPA doesn't matter.", False, False, None),
])
def test_requirements(text, citizen, clearance, gpa):
    assert requirements(text) == {"citizenship_required": citizen, "clearance_required": clearance, "min_gpa": gpa}


# --- URLs, descriptions, pay -----------------------------------------------

@pytest.mark.parametrize("url, key", [
    ("https://boards.greenhouse.io/acme/jobs/4012345?gh_src=x", "greenhouse:4012345"),
    ("https://job-boards.greenhouse.io/acme/jobs/4012345", "greenhouse:4012345"),
    ("https://acme.com/careers?gh_jid=4012345", "greenhouse:4012345"),
    ("https://jobs.lever.co/acme/3B66F322-55eb-4c4b-9b36-028dfcdd85e9/apply", "lever:3b66f322-55eb-4c4b-9b36-028dfcdd85e9"),
    ("https://jobs.ashbyhq.com/cohere/7133d205-5421-4336-a8e2-6037b5f55073/application", "ashby:7133d205-5421-4336-a8e2-6037b5f55073"),
    ("https://rbc.wd3.myworkdayjobs.com/rbcglobal1/job/TORONTO/Developer_R-0000187114?utm_source=Simplify",
     "workday:rbc:r-0000187114"),
    ("https://jobs.smartrecruiters.com/Ubisoft2/744000158126459-modeler", "smartrecruiters:744000158126459"),
    ("https://careers.amd.com/jobs/90301?utm_source=Simplify&ref=Simplify", "careers.amd.com/jobs/90301"),
])
def test_canonical_keys(url, key):
    assert canonical_key(url) == key


def test_clean_url_strips_tracking_only():
    assert clean_url("https://x.com/jobs/1?utm_source=Simplify&ref=Simplify&id=7") == "https://x.com/jobs/1?id=7"


def test_html_to_markdown_handles_escaped_greenhouse_html():
    md = html_to_markdown("&lt;h2&gt;About&lt;/h2&gt;&lt;p&gt;We build things for Canadian students every day.&lt;/p&gt;")
    assert md.startswith("## About") and "Canadian students" in md
    assert html_to_markdown("<p>short</p>") is None


@pytest.mark.parametrize("text, expected", [
    ("The pay range is $28 - $35 CAD per hour.", (28, 35, "CAD", "hour")),
    ("Salary: CA$52,000 – CA$68,000 per year", (52000, 68000, "CAD", "year")),
    ("$90k-$110k/yr USD", (90000, 110000, "USD", "year")),
    ("$3,600 - $4,500 per month", (3600, 4500, "CAD", "month")),
    ("**Pay range:**\n\n$54,600.00 - $103,350.00\n\nThe above pay scale", (54600, 103350, "CAD", "year")),
    ("**Salary:** $61,000 - $67,000 USD\n\nWant to start", (61000, 67000, "USD", "year")),
    ("A reasonable estimate of the pay range for this position is $26 - $28.5.", (26, 28, "CAD", "hour")),
    ("**Pay Details:** $23-$30 CAD hourly", (23, 30, "CAD", "hour")),
    ("pay range for this position is $26 - $28.5 CAD per/hr.", (26, 28, "CAD", "hour")),
    ("compensation range is between $4,000 to $5,000 CAD monthly.", (4000, 5000, "CAD", "month")),
])
def test_stated_pay(text, expected):
    s = parse_stated_pay(text)
    assert (s.min, s.max, s.currency, s.period) == expected


@pytest.mark.parametrize("text", [
    "We raised $20 - $30 million in 2025.", "401k matching", "Founded 2019 - 2020 per year", None,
    "Our customers save $40 - $60 on every order.",  # no pay word before it
    "The pay range is $4,000 - $5,000.",  # monthly or not? never inferred

])
def test_no_pay_when_not_stated(text):
    assert parse_stated_pay(text) is None


# --- sources ---------------------------------------------------------------

README = """
| Company | Role | Location | Apply | Date Posted |
|--------|------|----------|:-----:|--------------|
| SOTI | Software Developer Intern, Server (Summer 2027) | Mississauga, ON | [![Apply](https://img.shields.io/badge/-Apply-blue)](https://soti.wd3.myworkdayjobs.com/SOTI/job/Miss/Dev_R10647) | Oct 26, 2026 |
| ↳ | Systems Intern (Summer 2027) | Vancouver, BC | Closed🔒 | Oct 23, 2026 |
| Boson Ai | MScAC Intern &amp; Research | Toronto, ON<br>Remote in Canada | [Apply](https://jobs.lever.co/bosonai/3b66f322-55eb-4c4b-9b36-028dfcdd85e9/apply) | Oct 23, 2026 |
"""


def test_markdown_table():
    rows = parse_markdown_table(README, "canadian-tech-internships")
    assert [r.company_name for r in rows] == ["SOTI", "Boson Ai"]  # closed row without a link is skipped
    assert rows[0].job_url.startswith("https://soti.wd3")
    assert rows[0].posted_at == datetime(2026, 10, 26, tzinfo=timezone.utc)
    assert rows[1].locations == ["Toronto, ON; Remote in Canada"]


def test_simplify_mapping():
    [p] = parse_simplify([{
        "id": "abc", "company_name": "Acme", "title": "SWE Intern", "active": False,
        "terms": ["Fall 2027", "N/A"], "date_posted": 1793150868, "url": "https://x.com/1",
        "locations": ["Toronto, ON, Canada"], "category": "Software", "is_visible": True,
    }])
    assert p.term_hints == ["Fall 2027"] and not p.active and p.category_hint == "Software"


def test_board_from_url():
    assert board_from_url("https://job-boards.greenhouse.io/Hootsuite/jobs/1", "Hootsuite").slug == "hootsuite"
    assert board_from_url("https://boards.greenhouse.io/embed/job_app?for=acme&token=1", "Acme").slug == "acme"
    assert board_from_url("https://jobs.ashbyhq.com/cohere/abc", "Cohere").ats == "ashby"
    assert board_from_url("https://example.com/jobs/1", "X") is None


# --- pipeline --------------------------------------------------------------

def _p(**kw):
    base = dict(source="simplify", source_id="1", company_name="Acme", title="Software Engineer Intern",
                job_url="https://boards.greenhouse.io/acme/jobs/111", locations=["Toronto, ON"])
    base.update(kw)
    return RawPosting(**base)


def test_same_posting_from_list_and_ats_merges_into_one_row():
    ats = _p(source="greenhouse", source_id="111", job_url="https://job-boards.greenhouse.io/acme/jobs/111",
             description_html="<p>" + "Real description from the employer's board. " * 3 + "</p>")
    listed = _p(term_hints=["Summer 2027"], job_url="https://boards.greenhouse.io/acme/jobs/111?utm_source=Simplify")
    [row] = normalize([listed, ats], TODAY).records
    assert row["source"] == "greenhouse"
    assert row["terms"] == ["S2027"]  # term known only to the list survives the merge
    assert "Real description" in row["description_md"]
    assert row["job_url_canonical"] == "greenhouse:111"
    assert row["list_seen"]  # a list carried it, so the lead-time stamp is set
    [solo] = normalize([ats], TODAY).records
    assert not solo["list_seen"]


def test_filters_and_closed_postings():
    rows = normalize([
        _p(title="Senior Engineer", job_url="https://x.com/a"),
        _p(locations=["Seattle, WA"], job_url="https://x.com/b"),
        _p(title="SWE Intern (Fall 2026)", job_url="https://x.com/c"),  # term already started
        _p(job_url="https://x.com/d", posted_at=datetime(2026, 1, 1, tzinfo=timezone.utc)),  # stale
        _p(job_url="https://x.com/e", active=False),
        _p(title="SWE Intern (Summer 2027)", job_url="https://x.com/f"),
    ], TODAY)
    assert [r["job_url"] for r in rows.records] == ["https://x.com/f"]
    assert rows.closed_keys == {"x.com/e"}


def test_reposted_requisitions_collapse():
    rows = normalize([
        _p(job_url="https://careers.amd.com/jobs/1"),
        _p(job_url="https://careers.amd.com/jobs/2"),
        _p(job_url="https://careers.amd.com/jobs/3", locations=["Markham, ON"]),
    ], TODAY).records
    assert sorted(r["city"] for r in rows) == ["Markham", "Toronto"]


def test_pay_is_never_invented():
    [row] = normalize([_p()], TODAY).records
    assert row["salary_min"] is None and row["salary_source"] is None


def test_size_from_openings():
    from ingest.boards import size_from_openings
    from ingest.models import Board
    full = Board("Acme", "greenhouse", "acme")
    assert [size_from_openings(full, n) for n in (3, 30, 31, 300, 301)] == ["startup", "startup", "mid", "mid", "large"]
    assert size_from_openings(Board("T", "greenhouse", "tenstorrentuniversity"), 4) is None
    assert size_from_openings(Board("D", "greenhouse", "doordashcanada"), 4) is None
    assert size_from_openings(Board("B", "smartrecruiters", "BoschGroup"), 4) is None


def test_known_sizes_override_by_company_name():
    from ingest.boards import company_key, known_sizes
    sizes = known_sizes()
    assert sizes[company_key("Tenstorrent")] == "mid"
    assert sizes[company_key("Bosch Group")] == "large"


def test_known_domains_cover_list_found_boards():
    from ingest.boards import company_key, known_domains
    domains = known_domains()
    assert domains[company_key("Tenstorrent")] == "tenstorrent.com"  # boards.yaml
    assert domains[company_key("Huawei")] == "huawei.com"  # seeds.yaml company_domains


@pytest.mark.parametrize("url, domain", [
    ("https://careers.qualcomm.com/careers/job/1", "qualcomm.com"),
    ("https://www.google.com/about/careers/applications/jobs/results/1", "google.com"),
    ("https://rbc.wd3.myworkdayjobs.com/RBCGLOBAL1/job/1", "rbc.com"),
    ("https://jobs.example.co.uk/1", "example.co.uk"),
    ("https://job-boards.greenhouse.io/acme/jobs/1", None),
    ("https://qualcomm.eightfold.ai/careers?pid=1", None),
    ("https://jobs.lever.co/acme/1", None),
    ("not a url", None),
])
def test_domain_from_url(url, domain):
    assert domain_from_url(url) == domain


def test_company_domain_is_shared_across_a_companys_postings():
    rows = normalize([
        _p(title="SWE Intern (Summer 2027)", job_url="https://boards.greenhouse.io/acme/jobs/1"),
        _p(title="Data Intern (Summer 2027)", job_url="https://careers.acme.ca/jobs/2"),
    ], TODAY).records
    assert {r["company_domain"] for r in rows} == {"acme.ca"}


# --- Description enrichment ----------------------------------------------------

from ingest.enrich import apply_detail, detail_api_url, parse_detail


@pytest.mark.parametrize("url, api", [
    ("https://clio.wd3.myworkdayjobs.com/en-US/ClioCareerSite/job/Toronto/Software-Developer--Co-op_REQ-1577",
     "https://clio.wd3.myworkdayjobs.com/wday/cxs/clio/ClioCareerSite/job/Toronto/Software-Developer--Co-op_REQ-1577"),
    ("https://marvell.wd1.myworkdayjobs.com/MarvellCareers/job/Ottawa-Canada/Intern_2604525",
     "https://marvell.wd1.myworkdayjobs.com/wday/cxs/marvell/MarvellCareers/job/Ottawa-Canada/Intern_2604525"),
    ("https://qualcomm.eightfold.ai/careers/job/446721829439",
     "https://qualcomm.eightfold.ai/api/apply/v2/jobs/446721829439?domain=qualcomm.com"),
    ("https://careers.qualcomm.com/careers/job/446721829439",
     "https://qualcomm.eightfold.ai/api/apply/v2/jobs/446721829439?domain=qualcomm.com"),
    ("https://careers.amd.com/jobs/90301", None),
    ("https://acme.wd3.myworkdayjobs.com/en-US/careers", None),
])
def test_detail_api_url(url, api):
    assert detail_api_url(url) == api


def test_eightfold_custom_domain_dedupes():
    assert canonical_key("https://careers.qualcomm.com/careers/job/446721829439") == \
        canonical_key("https://qualcomm.eightfold.ai/careers/job/446721829439?utm_source=x") == "eightfold:446721829439"


def test_apply_detail_fills_description_and_derived_fields():
    record = {"title": "Software Developer Intern", "description_md": None, "salary_source": None, "posted_at": None,
              "job_type": "internship", "citizenship_required": False, "clearance_required": False, "min_gpa": None}
    html, posted = parse_detail({"jobPostingInfo": {
        "jobDescription": "<p>This is a 4-month co-op. Pay: $30 - $40 per hour. Must be a Canadian citizen.</p>",
        "startDate": "2026-11-13"}})
    assert apply_detail(record, html, posted)
    assert record["description_md"].startswith("This is a 4-month co-op")
    assert record["job_type"] == "coop"
    assert record["salary_source"] == "posted" and record["salary_min"] == 30
    assert record["posted_at"].startswith("2026-11-13")
    assert not apply_detail(dict(record, description_md=None), None, None)


def test_enrich_budget_defers_slow_sites_and_keeps_finished_ones():
    import asyncio
    from ingest.enrich import enrich

    class FakeClient:
        async def get_json(self, url, **kw):
            if "slow" in url:
                await asyncio.sleep(5)
            return {"jobPostingInfo": {"jobDescription": "<p>" + "Build tools for our co-op team. " * 3 + "</p>"}}

    def rec(tenant, key):
        return {"title": "Software Intern", "description_md": None, "salary_source": None, "posted_at": None,
                "job_url": f"https://{tenant}.wd3.myworkdayjobs.com/site/job/Toronto/Intern_{key}",
                "job_url_canonical": key}

    records = [rec("fast", "a"), rec("slow", "b"), rec("fast", "c")]
    stats = asyncio.run(enrich(FakeClient(), records, described={"c"}, budget_s=0.2))
    assert stats == {"filled": 1, "empty": 0, "not_found": 0, "failed": 0, "deferred": 1}
    assert records[0]["description_md"] and not records[1]["description_md"] and not records[2]["description_md"]


def test_get_with_one_attempt_fails_fast_on_429():
    import asyncio

    import httpx

    from ingest.http import PoliteClient

    calls = []

    def handler(req):
        calls.append(req.url)
        return httpx.Response(429)

    async def go():
        c = PoliteClient()
        c._client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        with pytest.raises(httpx.HTTPStatusError):
            await c.get("https://example.com/x", attempts=1)
        await c._client.aclose()

    asyncio.run(go())
    assert len(calls) == 1


# --- alerts ----------------------------------------------------------------

def test_alerts_group_per_device():
    from ingest.alerts import notifications
    row = lambda ep, i: {"endpoint": ep, "p256dh": "k", "auth": "a", "job_id": i, "title": f"Intern {i}",
                         "company_name": f"Co{i}", "place": "Toronto"}
    out = notifications([row("e1", 1), row("e1", 2), row("e2", 3), row("e2", 4), row("e2", 5)])
    e1 = [p for s, p in out if s["endpoint"] == "e1"]
    e2 = [p for s, p in out if s["endpoint"] == "e2"]
    assert [p["url"].rsplit("/", 1)[1] for p in e1] == ["1", "2"]  # few matches: one push each
    assert len(e2) == 1 and e2[0]["title"] == "3 new postings match you"  # many: one summary
    assert e2[0]["body"] == "Co3, Co4, Co5"


def test_posting_id_keys_only_apply_to_registry_hosts():
    from pathlib import Path

    import yaml

    from ingest.normalize import PHENOM_HOSTS, SUCCESSFACTORS_HOSTS

    employers = yaml.safe_load((Path(__file__).parents[1] / "employer_sources.yaml").read_text())["employers"]
    assert {e["host"] for e in employers if e["system"] == "successfactors"} == SUCCESSFACTORS_HOSTS
    assert {e["host"] for e in employers if e["system"] == "phenom"} == PHENOM_HOSTS
    assert canonical_key("https://jobs.scotiabank.com/job/Ajax-X-ON/601823617/") == "successfactors:jobs.scotiabank.com:601823617"
    assert canonical_key("https://jobs.bell.ca/ca/en/job/abc123/T") == "phenom:jobs.bell.ca:ABC123"
    # The same path shapes on any other host keep the host-and-path key.
    assert canonical_key("https://careers.example.com/job/Ajax-X-ON/601823617/") == "careers.example.com/job/Ajax-X-ON/601823617"
    assert canonical_key("https://careers.example.com/ca/en/job/ABC123/T") == "careers.example.com/ca/en/job/ABC123/T"
