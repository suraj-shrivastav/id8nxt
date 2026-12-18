from collections import defaultdict
from math import ceil
from statistics import median

from .usage import index_records, totals


def flagged_days(records, regions, service):
    expected = sum(len(locations) for name, locations in regions.items() if not service or name == service)
    by_day = defaultdict(list)
    for (day, name, _), record in records.items():
        if not service or service == name:
            by_day[day].append(record)

    rates = {}
    for day, readings in by_day.items():
        if len(readings) != expected:
            continue
        traffic = totals(readings)
        if traffic and traffic["requests"] >= 100:
            rates[day] = traffic["error_rate"]

    if len(rates) < 7:
        return None, {}
    typical = median(rates.values())
    threshold = max(1.5 * typical, typical + 0.0025)
    return typical, {day: rate for day, rate in rates.items() if rate >= threshold}


def calendar_spikes(rows, service, month):
    records, regions, _ = index_records(rows)
    _, spikes = flagged_days(records, regions, service)
    return {day: rate for day, rate in spikes.items() if day[:7] == month}


def history_record(key, record, notes):
    day, service, region = key
    if record is None:
        metrics = dict.fromkeys(("requests", "errors", "error_rate", "p95_ms", "cost_usd"))
    else:
        latency = record.get("p95_ms")
        cost = record.get("cost_usd")
        metrics = {
            **totals([record]),
            "p95_ms": latency if type(latency) in (int, float) and latency >= 0 else None,
            "cost_usd": cost if type(cost) in (int, float) else None,
        }
    return {"date": day, "service": service, "region": region, **metrics, "notes": notes}


def build_history(rows, service, day, page, page_size):
    records, regions, issues = index_records(rows)
    first_date = min((key[0] for key in records), default=None)
    last_date = max((key[0] for key in records), default=None)
    notes_by_key = defaultdict(list)
    for issue in issues:
        notes_by_key[(issue["date"], issue["service"], issue["region"])].append(issue["message"])

    if day is None:
        keys = [key for key in records if not service or key[1] == service]
    elif first_date and last_date and first_date <= day <= last_date:
        # Include gaps for known service-region pairs on a selected day.
        keys = [
            (day, name, region)
            for name, locations in regions.items()
            if not service or name == service
            for region in locations
        ]
    else:
        keys = []
    keys.sort(key=lambda key: key[1:])
    keys.sort(key=lambda key: key[0], reverse=True)

    summary = None
    if day and keys:
        available = [records[key] for key in keys if records.get(key) is not None]
        summary = {
            "totals": totals(available) if available else None,
            "unavailable": len(keys) - len(available),
        }
        if not summary["unavailable"]:
            typical, spikes = flagged_days(records, regions, service)
            if day in spikes:
                summary["usual_error_rate"] = typical

    total = len(keys)
    pages = ceil(total / page_size)
    page = min(page, max(1, pages))
    offset = (page - 1) * page_size
    return {
        "first_date": first_date,
        "last_date": last_date,
        "page": page,
        "page_size": page_size,
        "pages": pages,
        "total": total,
        "summary": summary,
        "records": [
            history_record(
                key, records.get(key), notes_by_key[key] if key in records else ["Missing record"]
            )
            for key in keys[offset:offset + page_size]
        ],
    }
