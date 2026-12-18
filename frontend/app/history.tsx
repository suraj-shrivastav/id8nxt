import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Calendar, { fullDateLabel } from "./calendar";
import { dateLabel, percent } from "./trend";

type Traffic = {
  requests: number | null;
  errors: number | null;
  error_rate: number | null;
};

type RecordRow = Traffic & {
  date: string;
  service: string;
  region: string;
  p95_ms: number | null;
  cost_usd: number | null;
  notes: string[];
};

type HistoryPage = {
  first_date: string | null;
  last_date: string | null;
  page: number;
  page_size: number;
  pages: number;
  total: number;
  summary: { totals: Traffic | null; unavailable: number; usual_error_rate?: number } | null;
  records: RecordRow[];
};

const number = new Intl.NumberFormat("en-US");
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function displayCount(count: number | null | undefined) {
  return count == null ? "—" : number.format(count);
}

function HistoryTable({ records, service, day }: { records: RecordRow[]; service: string; day: string }) {
  const showService = !day && !service;
  const showRegion = !day || !service;
  return (
    <div className="table-shell history-table">
      <table aria-label="Historical records">
        <thead>
          <tr>
            <th scope="col">{day ? (service ? "Region" : "Service") : "Date"}</th>
            {showService && <th scope="col">Service</th>}
            <th scope="col">Error rate</th>
            <th scope="col">Requests</th>
            <th scope="col">Errors</th>
            <th scope="col">p95 latency</th>
            <th scope="col">Cost</th>
            {showRegion && <th scope="col">Region</th>}
          </tr>
        </thead>
        <tbody>
          {records.map(row => (
            <tr key={row.date + "/" + row.service + "/" + row.region}>
              <th scope="row">
                {!day ? dateLabel(row.date) : service ? row.region : row.service}
                {row.notes.length > 0 && <small>{row.notes.join(" · ")}</small>}
              </th>
              {showService && <td>{row.service}</td>}
              <td>{row.error_rate == null ? "—" : percent(row.error_rate)}</td>
              <td>{displayCount(row.requests)}</td>
              <td>{displayCount(row.errors)}</td>
              <td>{row.p95_ms == null ? "—" : number.format(row.p95_ms) + " ms"}</td>
              <td>{row.cost_usd == null ? "—" : dollars.format(row.cost_usd)}</td>
              {showRegion && <td>{row.region}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function History({ service, latest, page, setPage }: {
  service: string; latest: string; page: number; setPage: (page: number) => void;
}) {
  const [day, setDay] = useState("");
  const [month, setMonth] = useState(latest.slice(0, 7));
  const [attempt, retry] = useState(0);
  const [response, setResponse] = useState<{ key: string; scope: string; data: HistoryPage | null }>();
  const [bounds, setBounds] = useState<{ first: string; last: string }>();
  const [calendar, setCalendar] = useState<{ key: string; spikes: Record<string, number> }>();
  const params = new URLSearchParams({ page: String(page) });
  if (service) params.set("service", service);
  if (day) params.set("day", day);
  const url = "/api/history?" + params.toString();
  const key = url + "#" + attempt;
  const scope = service + "/" + day;
  const settled = response?.key === key ? response : undefined;
  const data = response?.scope === scope ? response.data : undefined;
  const rate = data?.summary?.totals?.error_rate;
  const usualRate = data?.summary?.usual_error_rate;
  const aboveUsual = rate != null && usualRate != null ? ((rate - usualRate) * 100).toFixed(2) : null;
  const calendarQuery = new URLSearchParams({ service, month }).toString();

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/history/calendar?" + calendarQuery, { signal: controller.signal })
      .then(result => {
        if (!result.ok) throw new Error("Calendar markers unavailable");
        return result.json() as Promise<{ spikes: Record<string, number> }>;
      })
      .then(({ spikes }) => {
        if (!controller.signal.aborted) setCalendar({ key: calendarQuery, spikes });
      })
      .catch(() => {
        if (!controller.signal.aborted) setCalendar({ key: calendarQuery, spikes: {} });
      });
    return () => controller.abort();
  }, [calendarQuery]);

  useEffect(() => {
    const controller = new AbortController();
    fetch(url, { signal: controller.signal })
      .then(result => {
        if (!result.ok) throw new Error("History unavailable");
        return result.json() as Promise<HistoryPage>;
      })
      .then(data => {
        if (controller.signal.aborted) return;
        setResponse({ key, scope, data });
        if (data.first_date && data.last_date) setBounds({ first: data.first_date, last: data.last_date });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResponse({ key, scope, data: null });
      });
    return () => controller.abort();
  }, [key, scope, url]);

  return (
    <div className="history-layout">
      {bounds && (
        <Calendar month={month} first={bounds.first} last={bounds.last}
          spikes={calendar?.key === calendarQuery ? calendar.spikes : {}}
          selected={day} onMonth={setMonth}
          onDay={date => { setDay(date); setPage(1); }} />
      )}
      <section className="history-results" aria-busy={!settled}>
        <div className="history-heading">
          <h2>{day ? fullDateLabel.format(new Date(day)) : "Past records"}</h2>
          {data && !day && <span>{number.format(data.total)} records</span>}
        </div>
        {data?.summary && (
          <div className="panel day-summary">
            <dl>
              <div><dt>Requests</dt><dd>{displayCount(data.summary.totals?.requests)}</dd></div>
              <div><dt>Errors</dt><dd>{displayCount(data.summary.totals?.errors)}</dd></div>
              <div>
                <dt>Error rate</dt>
                <dd className="day-rate">
                  {percent(rate)}
                  {aboveUsual != null && (
                    <span className="rate-spike" title={`Historical median: ${percent(usualRate)}`}>
                      +{aboveUsual} pp above usual
                    </span>
                  )}
                </dd>
              </div>
            </dl>
            {data.summary.unavailable > 0 && (
              <p>{data.summary.unavailable} unavailable {data.summary.unavailable === 1 ? "record" : "records"}.
                {data.summary.totals && " Totals reflect available records."}</p>
            )}
          </div>
        )}
        {!settled && !data && <p className="panel" role="status">Loading past records…</p>}
        {settled && !data && (
          <div className="panel history-error">
            <p role="status">Past records are unavailable.</p>
            <button type="button" onClick={() => retry(value => value + 1)}>Try again</button>
          </div>
        )}
        {data && data.records.length === 0 && <p className="panel" role="status">No records for this selection.</p>}
        {data && data.records.length > 0 && (
          <HistoryTable records={data.records} service={service} day={day} />
        )}
        {data && data.pages > 1 && (
          <nav className="pagination" aria-label="History pages">
            <span role="status">{settled
              ? `${(data.page - 1) * data.page_size + 1}–${Math.min(data.page * data.page_size, data.total)} of ${data.total}`
              : "Loading page…"}</span>
            <button type="button" aria-disabled={!settled || data.page <= 1} aria-label="Previous page"
              onClick={() => { if (settled && data.page > 1) setPage(data.page - 1); }}><ChevronLeft size={17} /></button>
            <button type="button" aria-disabled={!settled || data.page >= data.pages} aria-label="Next page"
              onClick={() => { if (settled && data.page < data.pages) setPage(data.page + 1); }}><ChevronRight size={17} /></button>
          </nav>
        )}
      </section>
    </div>
  );
}
