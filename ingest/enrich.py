"""Fill in descriptions for list postings whose ATS has a public per-job JSON endpoint.

Lists (Simplify and friends) link to Workday and Eightfold career sites without a
description. Each posting is fetched once: postings already described in the database
are skipped, and the upsert keeps a stored description when a later run has none.
"""

from __future__ import annotations

import asyncio
import logging
import random
import re
from datetime import datetime, timezone
from urllib.parse import urlsplit

from .classify import job_type, requirements
from .http import NotFound, PoliteClient
from .normalize import EIGHTFOLD_DOMAINS, html_to_markdown, parse_stated_pay

log = logging.getLogger(__name__)

# Bounds the extra time a run spends here; the backlog clears over a few runs.
MAX_PER_RUN = 80
LOCALE = re.compile(r"^[a-z]{2}-[A-Z]{2}$")


def detail_api_url(url: str) -> str | None:
    """The public JSON endpoint for one posting, or None if its site isn't supported."""
    parts = urlsplit(url)
    host = parts.netloc.lower()
    segs = [s for s in parts.path.split("/") if s]
    if host.endswith(".myworkdayjobs.com"):
        if segs and LOCALE.match(segs[0]):
            segs = segs[1:]
        if len(segs) >= 3 and segs[1] == "job":
            tenant = host.split(".")[0]
            return f"https://{host}/wday/cxs/{tenant}/{segs[0]}/{'/'.join(segs[1:])}"
        return None
    if host.endswith(".myworkdaysite.com"):
        # https://wd3.myworkdaysite.com/en-US/recruiting/{tenant}/{site}/job/{place}/{title}_{req}
        if segs and LOCALE.match(segs[0]):
            segs = segs[1:]
        if len(segs) >= 5 and segs[0] == "recruiting" and segs[3] == "job":
            return f"https://{host}/wday/cxs/{segs[1]}/{segs[2]}/{'/'.join(segs[3:])}"
        return None
    m = re.search(r"/careers/job/(\d{12})$", parts.path.rstrip("/"))
    if not m:
        return None
    if host in EIGHTFOLD_DOMAINS:
        api_host, domain = EIGHTFOLD_DOMAINS[host]
    elif host.endswith(".eightfold.ai"):
        api_host, domain = host, f"{host.split('.')[0]}.com"
    else:
        return None
    return f"https://{api_host}/api/apply/v2/jobs/{m.group(1)}?domain={domain}"


def parse_detail(data: dict) -> tuple[str | None, datetime | None]:
    """(description HTML, posted date) from a Workday or Eightfold job response."""
    if "jobPostingInfo" in data:
        info = data["jobPostingInfo"]
        start = info.get("startDate")
        posted = datetime.fromisoformat(start).replace(tzinfo=timezone.utc) if start else None
        return info.get("jobDescription"), posted
    created = data.get("t_create")
    return data.get("job_description"), datetime.fromtimestamp(created, timezone.utc) if created else None


def apply_detail(record: dict, html: str | None, posted: datetime | None) -> bool:
    """Fill a record's description and the fields derived from it. True if it changed."""
    description = html_to_markdown(html)
    if not description:
        return False
    record["description_md"] = description
    record["job_type"] = job_type(record["title"], description)
    record.update(requirements(description))
    if not record["salary_source"] and (pay := parse_stated_pay(description)):
        record.update(salary_min=pay.min, salary_max=pay.max, salary_currency=pay.currency,
                      salary_period=pay.period, salary_source="posted")
    if posted and not record["posted_at"]:
        record["posted_at"] = posted.isoformat()
    return True


async def enrich(client: PoliteClient, records: list[dict], described: set[str], budget_s: float = 180) -> dict:
    todo = [(r, api) for r in records
            if not r["description_md"] and r["job_url_canonical"] not in described
            and (api := detail_api_url(r["job_url"]))]
    # Shuffled so a posting that keeps getting rate-limited can't block the same queue every hour.
    random.shuffle(todo)
    todo = todo[:MAX_PER_RUN]

    async def one(record: dict, api: str) -> str:
        try:
            # One try: a 429 backoff holds the host slot for ~35 s; the next hourly run retries anyway.
            data = await client.get_json(api, attempts=1)
            return "filled" if apply_detail(record, *parse_detail(data)) else "empty"
        except NotFound:
            return "not_found"
        except Exception as exc:  # one bad posting never fails the run
            log.warning("enrich %s: %r", api, exc)
            return "failed"

    # A rate-limited site retries with backoff; the budget keeps that from stalling the run.
    # Records are filled in place, so whatever finished in time is kept.
    tasks = [asyncio.create_task(one(r, api)) for r, api in todo]
    if not tasks:
        return {"filled": 0}
    done, pending = await asyncio.wait(tasks, timeout=budget_s)
    for t in pending:
        t.cancel()
    results = [t.result() for t in done]
    counts = {k: results.count(k) for k in ("filled", "empty", "not_found", "failed")}
    return {**counts, "deferred": len(pending)}
