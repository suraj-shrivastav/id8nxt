# Service health

The dashboard ranks services by estimated extra errors over the latest seven days. The lead service gets a 14-day error-rate chart and the latest day's rate. Pick a service to focus the summary, table, and data notes on it.

Open **History** for past readings, or click a service name in the overview to go directly to its records. The calendar limits the results to one day and shows traffic totals alongside regional latency and cost. **All dates** restores the newest-first list. History fetches 10 records at a time from `/api/history` with optional `service`, `day`, and `page` query parameters.

A red dot marks a daily error rate that is at least 50% and 0.25 percentage points above the median for the selected service or for all services combined. The calendar calculates that median from the available history and needs at least seven complete days with 100 or more requests each.

## Run locally

Use Python 3.11 or newer with `venv`, Node.js 20.9 or newer with npm, and Make on macOS or Linux. From the repository root, run

```sh
make run
```

Open [the dashboard](http://127.0.0.1:8000) or [the JSON snapshot](http://127.0.0.1:8000/api/usage). The command installs dependencies, exports the Next.js page, and starts FastAPI on port 8000. It needs access to the package registries. Stop with Ctrl+C. Run the command again after changing the frontend.

## How to read the numbers

Both weeks end relative to the newest date in `service-usage.json`. The bundled comparison covers Oct 24–30 against Oct 17–23, 2026.

- **Error rate** divides total errors by total requests, giving busier days their share of the weight.
- **Estimated extra errors** subtracts the errors expected at the previous week's rate from the observed errors. A negative value means fewer failures than expected at this week's traffic volume.
- **Weekly rate change** is the difference in rates in percentage points (pp). The latest day gives a separate check on how the service ended the week.

For example, `search` had 42,156 errors across 1,564,182 requests. Applying the previous week's rate (13,495 errors across 1,605,568 requests) gives about 13,147 expected errors. That puts `search` first with **29,009 extra errors**. The Oct 30 error rate was **3.59%**.

## Data quality

FastAPI caches the parsed file and reloads it when its modification timestamp or size changes. It trims service and region names, lowercases service names, and groups by date, service, and region. It rejects invalid keys and requires integer counts with `0 ≤ errors ≤ requests`.

- An identical Oct 12 `payments-api` row counts once.
- The two Oct 19 payments rows disagree after normalization. Both are excluded. The missing `web-gateway` row on the same date is reported separately.
- A missing, invalid, or conflicting service-region reading makes the affected week's comparison incomplete. A week with zero requests also has no rate. Both cases go below ranked services, with available latest-day results shown independently. Gaps in the chart mark days without a usable rate.
- Two missing p95 readings appear in data notes. The negative Oct 9 `search` cost is preserved in the input. Traffic metrics use only request and error counts.

**One improvement** would be to check coverage against a service inventory with active dates. The current check uses every region observed for each service, so a service absent from the entire file cannot be detected.

## Verify

From the repository root, run the data tests with

```sh
python3 -m unittest discover -s backend/tests -v
```

The tests cover normalized conflicts, duplicates, missing data, traffic weighting, and ranking. In the browser, select `payments-api` to see the Oct 19 conflict alongside its latest rate. Return to **All services** to restore the eight rows.
