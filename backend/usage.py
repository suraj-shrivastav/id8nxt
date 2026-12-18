from collections import defaultdict
from datetime import date, timedelta
from fractions import Fraction


METRICS = ("requests", "errors", "p95_ms", "cost_usd")
MESSAGES = {
    "invalid_key": "Invalid date, service or region",
    "conflict": "Conflicting records excluded",
    "duplicate": "Duplicate counted once",
    "invalid_counts": "Invalid traffic counts",
    "missing_latency": "Missing p95 latency",
    "missing": "Missing record",
}


def issue(kind, key):
    day, service, region = key
    return {
        "kind": kind, "date": day, "service": service, "region": region,
        "message": MESSAGES[kind],
    }


def identity(row):
    if not isinstance(row, dict):
        return None, None, None
    day, service, region = row.get("date"), row.get("service"), row.get("region")
    try:
        if date.fromisoformat(day).isoformat() != day:
            day = None
    except (TypeError, ValueError):
        day = None
    service = service.strip().lower() if isinstance(service, str) else None
    region = region.strip() if isinstance(region, str) else None
    return day, service or None, region or None


def resolve_group(key, rows, issues):
    first = rows[0]
    for row in rows[1:]:
        if any(
            type(row.get(field)) is not type(first.get(field))
            or row.get(field) != first.get(field)
            for field in METRICS
        ):
            issues.append(issue("conflict", key))
            return None

    if len(rows) > 1:
        issues.append(issue("duplicate", key))
    if first.get("p95_ms") is None:
        issues.append(issue("missing_latency", key))
    requests, errors = first.get("requests"), first.get("errors")
    if type(requests) is not int or type(errors) is not int or not 0 <= errors <= requests:
        issues.append(issue("invalid_counts", key))
        return None
    return first


def totals(records):
    if None in records:
        return None
    requests = sum(row["requests"] for row in records)
    errors = sum(row["errors"] for row in records)
    return {
        "requests": requests,
        "errors": errors,
        "error_rate": errors / requests if requests else None,
    }


def daily_totals(service, regions, dates, records, issues):
    days = []
    for day in dates:
        readings = []
        for region in regions:
            key = (day, service, region)
            # A present key with a null record already has a specific issue.
            if key not in records:
                issues.append(issue("missing", key))
            readings.append(records.get(key))
        days.append(totals(readings))
    return days


def compare_weeks(days):
    previous, current = totals(days[:7]), totals(days[7:])
    unavailable = {
        "previous_error_rate": None,
        "current_error_rate": None,
        "error_rate_change_pp": None,
        "estimated_extra_errors": None,
    }
    if previous is None or current is None:
        return {"status": "incomplete", **unavailable}
    if not previous["requests"] or not current["requests"]:
        return {"status": "zero_requests", **unavailable}

    baseline = Fraction(previous["errors"], previous["requests"])
    change = Fraction(current["errors"], current["requests"]) - baseline
    return {
        "status": "complete",
        "previous_error_rate": previous["error_rate"],
        "current_error_rate": current["error_rate"],
        "error_rate_change_pp": float(100 * change),
        "estimated_extra_errors": current["errors"] - current["requests"] * baseline,
    }


def impact_order(service):
    estimate = service["weekly"]["estimated_extra_errors"]
    return estimate is None, -(estimate or 0), service["service"]


def index_records(rows):
    issues = []
    groups = defaultdict(list)
    regions = defaultdict(set)
    for row in rows:
        key = identity(row)
        if None in key:
            issues.append(issue("invalid_key", key))
            continue
        _, service, region = key
        groups[key].append(row)
        regions[service].add(region)

    records = {key: resolve_group(key, group, issues) for key, group in groups.items()}
    return records, regions, issues


def build_dashboard(rows):
    records, regions, issues = index_records(rows)
    if not records:
        return {
            "latest_date": None, "previous_week": None, "current_week": None,
            "services": [], "issues": issues,
        }

    latest = date.fromisoformat(max(day for day, _, _ in records))
    dates = [(latest - timedelta(days=i)).isoformat() for i in range(13, -1, -1)]
    services = []
    for service, locations in regions.items():
        days = daily_totals(service, sorted(locations), dates, records, issues)
        services.append({
            "service": service,
            "latest_day": days[-1],
            "daily_error_rates": [day["error_rate"] if day else None for day in days],
            "weekly": compare_weeks(days),
        })

    # Close estimates can round to the same float. Rank exact fractions first.
    services.sort(key=impact_order)
    for row in services:
        weekly = row["weekly"]
        if weekly["estimated_extra_errors"] is not None:
            weekly["estimated_extra_errors"] = float(weekly["estimated_extra_errors"])

    return {
        "latest_date": dates[-1],
        "previous_week": {"start": dates[0], "end": dates[6]},
        "current_week": {"start": dates[7], "end": dates[13]},
        "services": services,
        "issues": issues,
    }
