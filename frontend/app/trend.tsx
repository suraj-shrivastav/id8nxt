import { useState } from "react";

const shortDate = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", timeZone: "UTC",
});

export function dateLabel(date: string) {
  return shortDate.format(new Date(date));
}

export function percent(rate: number | null | undefined) {
  return rate == null ? "Unavailable" : (rate * 100).toFixed(2) + "%";
}

export default function Trend({ rates, start }: {
  rates: (number | null)[];
  start: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const maximum = Math.max(0.001, ...rates.map(rate => rate ?? 0));
  const tick = maximum > 0.01 ? 0.01 : 0.002;
  const ceiling = Math.ceil(maximum / tick) * tick;
  const last = rates.length - 1;
  const active = hover ?? last;
  const dateAt = (index: number) => shortDate.format(Date.parse(start) + index * 86400000);
  const x = (day: number) => day / last * 100;
  const y = (rate: number) => 100 - rate / ceiling * 100;

  // Break the line wherever coverage is missing.
  const segments: number[][] = [];
  rates.forEach((rate, day) => {
    if (rate == null) return;
    if (day === 0 || rates[day - 1] == null) segments.push([]);
    segments[segments.length - 1].push(day);
  });

  return (
    <figure className="trend">
      <figcaption className="flex items-center justify-between">
        Daily error rate
        <span>{hover == null ? "Last 14 days" : dateAt(hover) + " · " + percent(rates[hover])}</span>
      </figcaption>
      <div
        className="plot"
        onPointerLeave={() => setHover(null)}
        onPointerMove={event => {
          const box = event.currentTarget.getBoundingClientRect();
          const day = Math.round((event.clientX - box.left) / box.width * last);
          setHover(Math.max(0, Math.min(day, last)));
        }}
      >
        {[1, 0.5, 0].map(level => (
          <div key={level} className="gridline" style={{ top: (1 - level) * 100 + "%" }}>
            <span>{Number((ceiling * level * 100).toFixed(2))}%</span>
          </div>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="area" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="currentColor" stopOpacity=".35" />
              <stop offset="1" stopColor="currentColor" stopOpacity=".015" />
            </linearGradient>
          </defs>
          {segments.map(days => {
            const points = days.map(day => x(day) + "," + y(rates[day]!)).join(" ");
            const left = x(days[0]);
            const right = x(days[days.length - 1]);
            return (
              <g key={left}>
                <polygon fill="url(#area)" points={left + ",100 " + points + " " + right + ",100"} />
                <polyline points={points} stroke="currentColor" strokeWidth="2.5"
                  vectorEffect="non-scaling-stroke" fill="none" strokeLinejoin="round" />
              </g>
            );
          })}
        </svg>
        {rates.map((rate, i) => rate != null && (
          <span key={i} className={active === i ? "point active" : "point"}
            style={{ left: x(i) + "%", top: y(rate) + "%" }} />
        ))}
        <div className="axis flex justify-between">
          {[0, 4, 9, last].map(day => <span key={day}>{dateAt(day)}</span>)}
        </div>
      </div>
      <ol className="sr-only">
        {rates.map((rate, day) => <li key={day}>{dateAt(day)} {percent(rate)}</li>)}
      </ol>
    </figure>
  );
}
