import { isoDate, monthStart } from "../lib/format";

export interface Range {
  date_from: string;
  date_to: string;
}

function presets(): { key: string; label: string; range: Range }[] {
  const now = new Date();
  const today = isoDate(now);
  const daysBack = (n: number) => isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
  const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0);
  return [
    { key: "mtd", label: "This month", range: { date_from: monthStart(now), date_to: today } },
    { key: "last", label: "Last month", range: { date_from: isoDate(lastMonthStart), date_to: isoDate(lastMonthEnd) } },
    { key: "7", label: "Last 7 days", range: { date_from: daysBack(6), date_to: today } },
    { key: "30", label: "Last 30 days", range: { date_from: daysBack(29), date_to: today } },
    { key: "90", label: "Last 90 days", range: { date_from: daysBack(89), date_to: today } },
  ];
}

export function defaultRange(): Range {
  return presets()[0].range;
}

export default function DateRange({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  const list = presets();
  const active = list.find((p) => p.range.date_from === value.date_from && p.range.date_to === value.date_to)?.key ?? "custom";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="Date range"
        value={active}
        onChange={(e) => {
          const p = list.find((x) => x.key === e.target.value);
          if (p) onChange(p.range);
        }}
      >
        {list.map((p) => (
          <option key={p.key} value={p.key}>
            {p.label}
          </option>
        ))}
        <option value="custom" disabled>
          Custom
        </option>
      </select>
      <input type="date" aria-label="From" value={value.date_from} max={value.date_to} onChange={(e) => e.target.value && onChange({ ...value, date_from: e.target.value })} />
      <input type="date" aria-label="To" value={value.date_to} min={value.date_from} onChange={(e) => e.target.value && onChange({ ...value, date_to: e.target.value })} />
    </div>
  );
}
