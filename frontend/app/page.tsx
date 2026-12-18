"use client";

import { useEffect, useRef, useState } from "react";
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, Bell, BookOpen,
  CalendarDays, ChevronDown, CircleAlert, CreditCard, Database, FileChartColumn,
  Globe, Image as ImageIcon, Layers, Search, ShieldCheck,
} from "lucide-react";
import Trend, { dateLabel, percent } from "./trend";
import History from "./history";
import ServiceFilter from "./service-filter";

type Service = {
  service: string;
  latest_day: { error_rate: number | null } | null;
  daily_error_rates: (number | null)[];
  weekly: {
    status: "complete" | "incomplete" | "zero_requests";
    previous_error_rate: number | null;
    current_error_rate: number | null;
    error_rate_change_pp: number | null;
    estimated_extra_errors: number | null;
  };
};

type Issue = {
  kind: string;
  service: string | null;
  date: string | null;
  region: string | null;
  message: string;
};

type Snapshot = {
  latest_date: string | null;
  previous_week: { start: string; end: string } | null;
  current_week: { start: string; end: string } | null;
  services: Service[];
  issues: Issue[];
};

const icons = new Map([
  ["search", Search], ["ledger", BookOpen], ["auth-api", ShieldCheck],
  ["reports", FileChartColumn], ["media-resize", ImageIcon], ["notifications", Bell],
  ["payments-api", CreditCard], ["web-gateway", Globe],
]);

const signedCount = new Intl.NumberFormat("en-US", {
  signDisplay: "exceptZero", maximumFractionDigits: 0,
});

function describeIssue(issue: Issue) {
  return [issue.date && dateLabel(issue.date), issue.region, issue.message].filter(Boolean).join(" · ");
}

function Notes({ issues }: { issues: Issue[] }) {
  if (!issues.length) return null;
  return (
    <details className="notes">
      <summary>
        <Database size={16} /> Data notes <span>{issues.length}</span> <ChevronDown size={15} />
      </summary>
      <ul>
        {issues.map((issue, index) => (
          <li key={index}>
            <strong>{issue.service ?? "Unknown service"}</strong>
            <div>{describeIssue(issue)}</div>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Summary({ item, latest, start, filtered }: {
  item: Service; latest: string; start: string; filtered: boolean;
}) {
  const { weekly, service, latest_day, daily_error_rates } = item;
  const impact = weekly.estimated_extra_errors;
  if (!filtered && (impact == null || impact <= 0)) {
    return (
      <section className="panel">
        {impact == null ? "No complete weekly comparisons." : "No increase among comparable services."}
      </section>
    );
  }
  const unavailable = weekly.status === "incomplete" ? "Incomplete" : "Unavailable";
  return (
    <section className="panel summary" aria-label="Weekly impact">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h2>{service}</h2>
          {!filtered && <span className="priority"><Activity size={15} /> Highest impact</span>}
        </div>
        <dl className="metrics">
          <div>
            <dt>Estimated extra errors</dt>
            <dd>{impact == null ? unavailable : signedCount.format(impact)}</dd>
          </div>
          <div>
            <dt>Weekly error rate</dt>
            <dd>{impact == null ? "—" : (
              <>{percent(weekly.previous_error_rate)} <ArrowRight size={19} aria-label="to" /> {percent(weekly.current_error_rate)}</>
            )}</dd>
          </div>
          <div>
            <dt>{dateLabel(latest)} error rate</dt>
            <dd>{percent(latest_day?.error_rate)}</dd>
          </div>
        </dl>
      </div>
      <Trend key={service} start={start} rates={daily_error_rates} />
    </section>
  );
}

function Change({ value }: { value: number }) {
  if (value === 0) return <>0 pp</>;
  const Arrow = value > 0 ? ArrowUpRight : ArrowDownRight;
  const magnitude = Math.abs(value);
  return (
    <span className={value > 0 ? "delta rising" : "delta falling"}>
      <Arrow size={15} strokeWidth={2.25} />
      <span className="sr-only">{value > 0 ? "Up" : "Down"}</span>
      {magnitude < 0.005 ? "<0.01" : magnitude.toFixed(2)} pp
    </span>
  );
}

function ServiceTable({ rows, issues, start, latest, onHistory }: {
  rows: Service[]; issues: Issue[]; start: string; latest: string;
  onHistory: (service: string) => void;
}) {
  return (
    <div className="table-shell">
      <table aria-label="Service breakdown">
        <thead>
          <tr>
            <th>Service</th>
            <th>Est. extra errors</th>
            <th>Weekly rate change</th>
            <th>{dateLabel(latest)} error rate</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ service, weekly, latest_day }) => {
            const Icon = icons.get(service) ?? Layers;
            const coverage = issues.find(issue =>
              issue.service === service && issue.date && issue.date >= start &&
              ["missing", "conflict", "invalid_counts"].includes(issue.kind)
            );
            return (
              <tr key={service}>
                <th scope="row">
                  <div className="flex items-center gap-3">
                    <span className="service-icon"><Icon size={17} /></span>
                    <div>
                      <button className="history-link" type="button"
                        aria-label={"View " + service + " history"} onClick={() => onHistory(service)}>
                        {service}
                      </button>
                      {weekly.status === "incomplete" && coverage && (
                        <small>{coverage.date && dateLabel(coverage.date)} · {coverage.message}</small>
                      )}
                    </div>
                  </div>
                </th>
                <td>{weekly.estimated_extra_errors == null ? "—" : signedCount.format(weekly.estimated_extra_errors)}</td>
                <td>{weekly.error_rate_change_pp == null ? (
                  <span className="unavailable"><CircleAlert size={14} />
                    {weekly.status === "incomplete" ? "Incomplete" : "Unavailable"}
                  </span>
                ) : <Change value={weekly.error_rate_change_pp} />}</td>
                <td>{percent(latest_day?.error_rate)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function Dashboard() {
  const [data, setData] = useState<Snapshot | null>(null);
  const [failed, setFailed] = useState(false);
  const [selection, setSelection] = useState("");
  const [view, setView] = useState<"overview" | "history">("overview");
  const [historyPage, setHistoryPage] = useState(1);
  const historyButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/usage", { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error("Usage unavailable");
        return response.json();
      })
      .then(setData)
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, []);

  const rows = data?.services.filter(row => !selection || row.service === selection) ?? [];
  const issues = data?.issues.filter(issue => !selection || issue.service === selection) ?? [];
  const current = data?.current_week;
  const previous = data?.previous_week;
  const latest = data?.latest_date;

  function selectService(service: string) {
    setSelection(service);
    setHistoryPage(1);
  }

  function openServiceHistory(service: string) {
    selectService(service);
    setView("history");
    historyButton.current?.focus();
  }

  return (
    <div className="shell">
      <header className="flex items-center justify-between">
        <img src="/id8nxt.svg" alt="ID8NXT" width="133" height="64" />
        {view === "overview" && <Notes issues={issues} />}
      </header>
      <main>
        <div className="title-row">
          <h1>Service health</h1>
          {view === "overview" && previous && current && latest && (
            <div className="dates">
              <CalendarDays size={17} />
              {dateLabel(current.start)} – {dateLabel(latest)}, {latest.slice(0, 4)}
              <span>vs {dateLabel(previous.start)} – {dateLabel(previous.end)}</span>
            </div>
          )}
        </div>
        {data && rows.length && previous && latest ? (
          <>
            <div className="view-controls">
              <nav className="view-nav" aria-label="Dashboard views">
                <button type="button" aria-pressed={view === "overview"}
                  onClick={() => setView("overview")}>Overview</button>
                <button type="button" ref={historyButton} aria-pressed={view === "history"}
                  onClick={() => { if (view !== "history") setHistoryPage(1); setView("history"); }}>
                  History
                </button>
              </nav>
              <ServiceFilter services={data.services.map(row => row.service).sort()}
                value={selection} onChange={selectService} />
            </div>
            {view === "history" ? (
              <History service={selection} latest={latest} page={historyPage} setPage={setHistoryPage} />
            ) : (
              <>
                <Summary item={rows[0]} latest={latest} start={previous.start} filtered={!!selection} />
                <div className="toolbar"><h2>Service breakdown</h2></div>
                <ServiceTable rows={rows} issues={issues} start={previous.start} latest={latest}
                  onHistory={openServiceHistory} />
                <p className="footnote">
                  Extra errors compare actual failures with the number expected at the previous week’s error rate.
                  Weekly change is in percentage points (pp).
                </p>
              </>
            )}
          </>
        ) : (
          <p role="status" className="panel">
            {failed ? "Service usage is unavailable. Reload to try again." :
              data ? "No service data available." : "Loading service data…"}
          </p>
        )}
      </main>
    </div>
  );
}
