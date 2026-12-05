"""Instant alerts: Web Push to Pro users for new postings that match their targets.

The database claims each new posting once (ingest_claim_alerts), so overlapping runs never double-send.
Needs VAPID_PRIVATE_KEY (the pair of NEXT_PUBLIC_VAPID_PUBLIC_KEY); without it nothing is claimed or sent.
"""

from __future__ import annotations

import json
import logging
import os

SITE = os.environ.get("SITE_URL", "https://trackr-portal.vercel.app").rstrip("/")
# Several matches in one run become a single summary, so a busy morning isn't a burst of buzzes.
MAX_SINGLE = 2

log = logging.getLogger("ingest.alerts")


def notifications(rows: list[dict]) -> list[tuple[dict, dict]]:
    """(subscription, payload) pairs: one per posting, or one summary per device past MAX_SINGLE."""
    by_device: dict[str, list[dict]] = {}
    for r in rows:
        by_device.setdefault(r["endpoint"], []).append(r)
    out = []
    for endpoint, jobs in by_device.items():
        sub = {"endpoint": endpoint, "keys": {"p256dh": jobs[0]["p256dh"], "auth": jobs[0]["auth"]}}
        if len(jobs) <= MAX_SINGLE:
            out += [(sub, {"title": f"{j['company_name']} · {j['title']}", "body": f"Just posted · {j['place']}",
                           "url": f"/discover/{j['job_id']}", "tag": str(j["job_id"])}) for j in jobs]
        else:
            names = ", ".join(dict.fromkeys(j["company_name"] for j in jobs))
            out.append((sub, {"title": f"{len(jobs)} new postings match you", "body": names[:120],
                              "url": "/discover?sort=recent", "tag": "trackr-batch"}))
    return out


def send_alerts(store) -> dict:
    key = os.environ.get("VAPID_PRIVATE_KEY")
    if not key:
        return {"skipped": "no VAPID_PRIVATE_KEY"}
    from pywebpush import WebPushException, webpush

    stats = {"sent": 0, "dropped": 0, "failed": 0}
    for sub, payload in notifications(store.claim_alerts()):
        try:
            webpush(sub, json.dumps(payload), vapid_private_key=key, vapid_claims={"sub": SITE}, ttl=3600)
            stats["sent"] += 1
        except WebPushException as exc:
            status = exc.response.status_code if exc.response is not None else None
            if status in (404, 410):  # unsubscribed or expired
                store.drop_push(sub["endpoint"])
                stats["dropped"] += 1
            else:
                stats["failed"] += 1
                log.warning("push failed: %s", status)
    return stats
