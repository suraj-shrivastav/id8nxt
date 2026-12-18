import { ChevronLeft, ChevronRight } from "lucide-react";
import { percent } from "./trend";

const monthLabel = new Intl.DateTimeFormat("en-US", {
  month: "long", year: "numeric", timeZone: "UTC",
});
export const fullDateLabel = new Intl.DateTimeFormat("en-US", {
  dateStyle: "long", timeZone: "UTC",
});

export default function Calendar({ month, first, last, selected, spikes, onMonth, onDay }: {
  month: string;
  first: string;
  last: string;
  selected: string;
  spikes: Record<string, number>;
  onMonth: (month: string) => void;
  onDay: (day: string) => void;
}) {
  const start = new Date(month + "-01");
  const year = start.getUTCFullYear();
  const index = start.getUTCMonth();
  const previous = new Date(Date.UTC(year, index - 1, 1)).toISOString().slice(0, 7);
  const next = new Date(Date.UTC(year, index + 1, 1)).toISOString().slice(0, 7);
  const days = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
  const offset = (start.getUTCDay() + 6) % 7;

  return (
    <aside className="panel calendar" aria-label="History calendar">
      <div className="calendar-heading">
        <button type="button" aria-label="Previous month" disabled={previous < first.slice(0, 7)}
          onClick={() => onMonth(previous)}><ChevronLeft size={18} /></button>
        <h2 aria-live="polite">{monthLabel.format(start)}</h2>
        <button type="button" aria-label="Next month" disabled={next > last.slice(0, 7)}
          onClick={() => onMonth(next)}><ChevronRight size={18} /></button>
      </div>
      <div className="calendar-grid">
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map(day => (
          <span className="weekday" key={day} aria-hidden="true">{day}</span>
        ))}
        {Array.from({ length: days }, (_, index) => {
          const day = index + 1;
          const date = month + "-" + String(day).padStart(2, "0");
          const spike = spikes[date];
          const label = fullDateLabel.format(new Date(date));
          const description = spike == null ? undefined : "Unusually high error rate, " + percent(spike);
          return (
            <button key={date} type="button" disabled={date < first || date > last}
              aria-label={description ? label + ", " + description : label}
              title={description}
              aria-pressed={selected === date}
              style={day === 1 ? { gridColumnStart: offset + 1 } : undefined}
              onClick={() => onDay(date)}>
              {day}
              {description && <span className="spike-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
      {Object.keys(spikes).length > 0 && (
        <p className="spike-key"><span className="spike-dot" aria-hidden="true" /> Unusually high error rate</p>
      )}
      <button type="button" className="all-dates" aria-pressed={!selected} onClick={() => onDay("")}>
        All dates
      </button>
    </aside>
  );
}
