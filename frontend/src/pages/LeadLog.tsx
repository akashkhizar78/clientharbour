import { useMemo, useState, type ReactNode } from "react";
import { useLeads, useSettings } from "../api/hooks";
import type { Lead } from "../api/types";
import { STATUSES } from "../api/types";
import { useOpenLead } from "../components/drawer";
import Filters, { useLeadFilterState } from "../components/Filters";
import { Empty, hasFlag, PageHeader, Spinner, StatusChip } from "../components/ui";
import { dateShort, dateTime, MEETING_LABELS, money, num, relative, SALE_TYPE_LABELS } from "../lib/format";

type Col = {
  key: string;
  label: string;
  value: (l: Lead) => string | number | null;
  render?: (l: Lead) => ReactNode;
  align?: "right";
  danger?: (l: Lead) => boolean;
};

export default function LeadLog() {
  const { data: settings } = useSettings();
  const [filters, setFilters] = useLeadFilterState();
  const [status, setStatus] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const { data: leads, isLoading } = useLeads({ ...filters, status, date_from: dateFrom, date_to: dateTo });
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 }>({ key: "created_at", dir: -1 });
  const openLead = useOpenLead();
  const labels = settings?.status_labels ?? ({} as Record<string, string>);

  const cols: Col[] = useMemo(
    () => [
      { key: "name", label: "Lead", value: (l) => l.name, render: (l) => <span className="font-medium">{l.name}</span> },
      { key: "company", label: "Company", value: (l) => l.company },
      { key: "status", label: "Deal stage", value: (l) => l.status, render: (l) => <StatusChip lead={l} labels={labels} /> },
      { key: "source", label: "Lead source", value: (l) => l.source },
      { key: "setter", label: "Setter", value: (l) => l.setter_name },
      { key: "closer", label: "Closer", value: (l) => l.closer_name },
      { key: "email", label: "Email", value: (l) => l.email },
      { key: "phone", label: "Phone", value: (l) => l.phone },
      { key: "created_at", label: "Create date", value: (l) => l.created_at, render: (l) => dateTime(l.created_at) },
      { key: "speed", label: "Speed to lead", value: (l) => l.speed_to_lead_minutes, render: (l) => (l.speed_to_lead_minutes === null ? "" : `${num(l.speed_to_lead_minutes)} min`), align: "right" },
      { key: "booked", label: "Booked", value: (l) => l.meeting?.booked_at ?? null, render: (l) => dateShort(l.meeting?.booked_at) },
      {
        key: "meeting",
        label: "Next meeting",
        value: (l) => l.meeting?.scheduled_for ?? null,
        render: (l) => dateTime(l.meeting?.scheduled_for),
        danger: (l) => l.flags.booking_lag,
      },
      { key: "mstatus", label: "Meeting status", value: (l) => l.meeting?.status ?? null, render: (l) => (l.meeting ? MEETING_LABELS[l.meeting.status] : "") },
      { key: "offer", label: "Offer", value: (l) => (l.offer_made === null ? null : l.offer_made ? 1 : 0), render: (l) => (l.offer_made === null ? "" : l.offer_made ? "Yes" : "No") },
      { key: "sale_type", label: "Sale type", value: (l) => l.sale_type, render: (l) => (l.sale_type ? SALE_TYPE_LABELS[l.sale_type] : "") },
      { key: "loss", label: "Closed lost reason", value: (l) => l.loss_reason },
      { key: "deal", label: "Amount", value: (l) => l.deal_value, render: (l) => (l.deal_value === null ? "" : money(l.deal_value)), align: "right" },
      { key: "deposits", label: "Deposit", value: (l) => l.deposits, render: (l) => (l.deposits ? money(l.deposits) : ""), align: "right" },
      { key: "cash", label: "Cash", value: (l) => l.cash_collected, render: (l) => (l.cash_collected ? money(l.cash_collected) : ""), align: "right" },
      {
        key: "pif",
        label: "Paid in full",
        value: (l) => l.paid_in_full_on,
        render: (l) => (l.paid_in_full_on ? dateShort(l.paid_in_full_on) : l.flags.deposit_unpaid ? "Unpaid" : ""),
        danger: (l) => l.flags.deposit_unpaid,
      },
      { key: "refunds", label: "Refunds", value: (l) => l.refunds, render: (l) => (l.refunds ? money(l.refunds) : ""), align: "right" },
      { key: "earn_s", label: "Setter earn.", value: (l) => l.setter_earnings, render: (l) => (l.setter_earnings ? money(l.setter_earnings) : ""), align: "right" },
      { key: "earn_c", label: "Closer earn.", value: (l) => l.closer_earnings, render: (l) => (l.closer_earnings ? money(l.closer_earnings) : ""), align: "right" },
      {
        key: "touch",
        label: "Last contacted",
        value: (l) => l.last_touch_at,
        render: (l) => relative(l.last_touch_at),
        danger: (l) => l.flags.aging,
      },
    ],
    [labels],
  );

  const rows = useMemo(() => {
    const col = cols.find((c) => c.key === sort.key) ?? cols[0];
    return [...(leads ?? [])].sort((a, b) => {
      const va = col.value(a);
      const vb = col.value(b);
      if (va === vb) return 0;
      if (va === null || va === "") return 1;
      if (vb === null || vb === "") return -1;
      return (va < vb ? -1 : 1) * sort.dir;
    });
  }, [leads, sort, cols]);

  if (!settings) return <Spinner />;
  const totals = rows.reduce(
    (t, l) => ({ deal: t.deal + (l.status === "won" ? l.deal_value ?? 0 : 0), cash: t.cash + l.cash_collected }),
    { deal: 0, cash: 0 },
  );

  return (
    <>
      <PageHeader
        title="Leads"
        subtitle={`${rows.length} leads · ${money(totals.deal)} won · ${money(totals.cash)} collected`}
        actions={
          <a className="btn-secondary" href="/api/export/leads.csv">
            ⇩ Export CSV
          </a>
        }
      />
      <div className="card mb-4 flex flex-wrap items-center gap-2 p-3">
      <Filters value={filters} onChange={setFilters} className="contents" />
      <div className="contents">
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All deal stages</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {labels[s]}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1.5">
          Create date from <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </label>
        <label className="flex items-center gap-1.5">
          to <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </label>
        {(status || dateFrom || dateTo) && (
          <button className="btn-ghost" onClick={() => { setStatus(""); setDateFrom(""); setDateTo(""); }}>
            Clear
          </button>
        )}
      </div>
      </div>

      {isLoading ? (
        <Spinner />
      ) : rows.length === 0 ? (
        <Empty>No leads match these filters.</Empty>
      ) : (
        <div className="card scroll-thin overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-harbour-50/60 text-left text-xs text-slate-600">
                {cols.map((c, i) => (
                  <th
                    key={c.key}
                    className={`cursor-pointer select-none whitespace-nowrap px-3 py-2.5 font-medium hover:text-slate-800 ${
                      c.align === "right" ? "text-right" : ""
                    } ${i === 0 ? "sticky left-0 z-10 bg-harbour-50" : ""}`}
                    onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? ((-s.dir) as 1 | -1) : 1 }))}
                    aria-sort={sort.key === c.key ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
                  >
                    {c.label}
                    {sort.key === c.key && (sort.dir === 1 ? " ▲" : " ▼")}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((l) => (
                <tr key={l.id} onClick={() => openLead(l.id)} className={`cursor-pointer hover:bg-slate-50 ${hasFlag(l.flags) ? "bg-red-50/40" : ""}`}>
                  {cols.map((c, i) => {
                    const danger = c.danger?.(l);
                    return (
                      <td
                        key={c.key}
                        className={`whitespace-nowrap px-3 py-2 ${c.align === "right" ? "text-right tabular-nums" : ""} ${
                          danger ? "font-medium text-red-700" : ""
                        } ${i === 0 ? "sticky left-0 bg-surface" : ""}`}
                      >
                        {c.render ? c.render(l) : (c.value(l) ?? "")}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
