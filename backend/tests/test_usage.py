import unittest

from backend.history import build_history, calendar_spikes
from backend.usage import build_dashboard


def reading(service, day, requests=100, errors=1):
    return {
        "date": f"2026-10-{day:02d}",
        "service": service,
        "region": "east",
        "requests": requests,
        "errors": errors,
        "p95_ms": 80,
        "cost_usd": 3.2,
    }


class DashboardTests(unittest.TestCase):
    def test_duplicate_conflict_missing_day_and_missing_latency(self):
        rows = [reading("api", day) for day in range(1, 15) if day != 9]
        rows.extend([
            reading(" API ", 5, errors=3),
            reading("api", 14),
            dict(reading("api", 14, 300, 7), region=" west ", p95_ms=None),
        ])
        rows.extend(dict(reading("api", day), region="west") for day in range(1, 14))

        snapshot = build_dashboard(rows)
        service, = snapshot["services"]
        self.assertEqual(service["latest_day"], {"requests": 400, "errors": 8, "error_rate": 0.02})
        self.assertEqual(service["weekly"]["status"], "incomplete")
        rates = service["daily_error_rates"]
        self.assertEqual(len(rates), 14)
        self.assertIsNone(rates[4])
        self.assertIsNone(rates[8])
        self.assertEqual(rates[-1], 0.02)
        self.assertCountEqual(
            [(i["kind"], i["date"], i["region"]) for i in snapshot["issues"]],
            [
                ("conflict", "2026-10-05", "east"),
                ("missing", "2026-10-09", "east"),
                ("duplicate", "2026-10-14", "east"),
                ("missing_latency", "2026-10-14", "west"),
            ],
        )

    def test_weekly_impact_uses_total_volume_and_ranks_complete_services_first(self):
        baseline = [(100, 1)] * 6 + [(400, 4)]
        histories = {
            "alpha": baseline + [(100, 1)] * 6 + [(400, 6)],
            "beta": baseline + [(300, 3)] * 6 + [(1200, 27)],
            "absent": baseline,
        }
        snapshot = build_dashboard([
            reading(service, day, requests, errors)
            for service, history in histories.items()
            for day, (requests, errors) in enumerate(history, start=1)
        ])
        services = snapshot["services"]
        self.assertEqual([s["service"] for s in services], ["beta", "alpha", "absent"])
        first, second, missing = [s["weekly"] for s in services]
        self.assertEqual(first["status"], "complete")
        self.assertEqual(first["previous_error_rate"], 0.01)
        self.assertEqual(first["current_error_rate"], 0.015)
        self.assertAlmostEqual(first["error_rate_change_pp"], 0.5)
        self.assertEqual(first["estimated_extra_errors"], 15)
        self.assertEqual(second["estimated_extra_errors"], 2)
        self.assertEqual(missing, {
            "status": "incomplete",
            "previous_error_rate": None,
            "current_error_rate": None,
            "error_rate_change_pp": None,
            "estimated_extra_errors": None,
        })


class HistoryTests(unittest.TestCase):
    def test_calendar_flags_only_complete_high_rate_days_for_the_selected_scope(self):
        rows = [reading("search", day, 1000, 10) for day in range(1, 10)]
        rows += [reading("ledger", day, 9000, 90) for day in range(1, 12)]
        rows += [
            reading("search", 10, 1000, 30),
            reading("search", 11, 1000, 40),
            reading("SEARCH", 11, 1000, 45),
            reading("search", 12, 20, 8),
        ]

        self.assertEqual(calendar_spikes(rows, "search", "2026-10"), {"2026-10-10": 0.03})
        self.assertEqual(calendar_spikes(rows, "ledger", "2026-10"), {})
        self.assertEqual(calendar_spikes(rows, "", "2026-10"), {})
        self.assertEqual(calendar_spikes(rows, "search", "2026-09"), {})
        self.assertEqual(calendar_spikes(rows[:6], "search", "2026-10"), {})
        flagged = build_history(rows, "search", "2026-10-10", 1, 10)["summary"]
        self.assertEqual(flagged["usual_error_rate"], 0.01)
        self.assertEqual(flagged["totals"]["error_rate"], 0.03)
        regular = build_history(rows, "search", "2026-10-09", 1, 10)["summary"]
        self.assertNotIn("usual_error_rate", regular)

    def test_history_paginates_after_filtering_and_deduplicating(self):
        rows = [reading(name, day) for name in ("search", "payments") for day in range(1, 13)]
        rows.append(reading(" SEARCH ", 12))

        first = build_history(rows, "search", None, 1, 10)
        last = build_history(rows, "search", None, 2, 10)

        self.assertEqual((first["total"], first["pages"]), (12, 2))
        self.assertEqual(len(first["records"]), 10)
        self.assertEqual(first["records"][0]["notes"], ["Duplicate counted once"])
        self.assertEqual([record["date"] for record in last["records"]], ["2026-10-02", "2026-10-01"])
        self.assertTrue(all(record["service"] == "search" for record in first["records"]))

    def test_day_keeps_conflicts_and_missing_records_visible(self):
        rows = [
            reading("search", 1), reading("payments", 1), reading("gateway", 1),
            reading("search", 2, 300, 6), reading("payments", 2), reading("PAYMENTS", 2, 200, 3),
        ]

        day = build_history(rows, "", "2026-10-02", 1, 2)

        self.assertEqual(day["total"], 3)
        self.assertEqual(day["summary"], {
            "totals": {"requests": 300, "errors": 6, "error_rate": 0.02},
            "unavailable": 2,
        })
        self.assertEqual([record["requests"] for record in day["records"]], [None, None])
        self.assertEqual([record["notes"] for record in day["records"]], [
            ["Missing record"], ["Conflicting records excluded"],
        ])
        self.assertEqual(build_history([], "", "2026-10-02", 1, 2)["records"], [])
