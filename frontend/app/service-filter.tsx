import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, ListFilter } from "lucide-react";

export default function ServiceFilter({ services, value, onChange }: {
  services: string[];
  value: string;
  onChange: (service: string) => void;
}) {
  const menuId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const options = useRef<(HTMLButtonElement | null)[]>([]);
  const [open, setOpen] = useState(false);
  const choices = ["", ...services];
  const selectedIndex = choices.indexOf(value);
  const label = value || "All services";

  useEffect(() => {
    if (!open) return;
    options.current[Math.max(0, selectedIndex)]?.focus();
    function dismiss(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open, selectedIndex]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  return (
    <div ref={root} className="service-filter" onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <button type="button" className="filter-trigger" ref={trigger}
        aria-label={"Filter by service: " + label} aria-haspopup="listbox" aria-expanded={open}
        aria-controls={open ? menuId : undefined} onClick={() => setOpen(active => !active)}
        onKeyDown={event => {
          if (event.key === "Escape" && open) close();
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
          }
        }}>
        <ListFilter size={17} />
        <span>{label}</span>
        <ChevronDown size={16} className="filter-chevron" />
      </button>
      {open && (
        <div id={menuId} role="listbox" aria-label="Services" className="filter-menu"
          onKeyDown={event => {
            const index = options.current.indexOf(document.activeElement as HTMLButtonElement);
            if (event.key === "Escape") {
              event.preventDefault();
              close();
              return;
            }
            let target: number;
            switch (event.key) {
              case "ArrowDown": target = Math.min(index + 1, choices.length - 1); break;
              case "ArrowUp": target = Math.max(index - 1, 0); break;
              case "Home": target = 0; break;
              case "End": target = choices.length - 1; break;
              default: return;
            }
            event.preventDefault();
            options.current[target]?.focus();
          }}>
          {choices.map((service, index) => (
            <button type="button" key={service} ref={node => { options.current[index] = node; }}
              role="option" aria-selected={service === value} tabIndex={-1}
              onClick={() => { onChange(service); close(); }}>
              {service || "All services"}
              {service === value && <Check size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
