"""The curated and discovered company job boards in boards.yaml.

`python -m ingest.discover` refreshes it. The Edge Function ingest reads it, with seeds.yaml,
through supabase/functions/ingest-fast/config.gen.ts.
"""

from __future__ import annotations

from pathlib import Path

import yaml

from .models import Board

BOARDS_FILE = Path(__file__).with_name("boards.yaml")


def load_boards(path: Path = BOARDS_FILE) -> list[Board]:
    if not path.exists():
        return []
    data = yaml.safe_load(path.read_text()) or {}
    return [Board(**b) for b in data.get("boards", [])]


def merge_boards(*groups: list[Board]) -> list[Board]:
    """First occurrence wins, so curated entries keep their company name and size."""
    seen: dict[tuple[str, str], Board] = {}
    for group in groups:
        for b in group:
            seen.setdefault((b.ats, b.slug.lower()), b)
    return list(seen.values())
