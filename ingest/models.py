from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime


@dataclass
class Salary:
    min: int | None
    max: int | None
    currency: str = "CAD"
    period: str = "hour"  # hour | month | year


@dataclass
class RawPosting:
    """A posting as a source reports it, before filtering and normalization."""

    source: str
    source_id: str | None
    company_name: str
    title: str
    job_url: str
    locations: list[str]
    description_html: str | None = None
    posted_at: datetime | None = None
    company_domain: str | None = None
    company_size: str | None = None
    # Country the source states (ISO-2), used to resolve bare "Remote" locations.
    country_hint: str | None = None
    workplace_hint: str | None = None  # remote | hybrid | onsite
    term_hints: list[str] = field(default_factory=list)  # e.g. ["Summer 2027"]
    category_hint: str | None = None
    salary: Salary | None = None
    active: bool = True
    # The posting's detail API URL, where the board gives one (SmartRecruiters).
    detail_ref: str | None = None


@dataclass
class Board:
    company: str
    ats: str  # greenhouse | lever | ashby | workable | smartrecruiters | recruitee
    slug: str
    size: str | None = None  # startup | mid | large
    domain: str | None = None
