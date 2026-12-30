"""Tests for the helpers board discovery (discover.py) uses: location parsing and the polite client."""

import pytest

from ingest.locations import parse_locations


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


def test_multi_location_keeps_only_canada():
    locs = parse_locations(["Toronto, ON; San Francisco, CA; Vancouver, BC"])
    assert [l.city for l in locs] == ["Toronto", "Vancouver"]


# --- http ------------------------------------------------------------------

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
