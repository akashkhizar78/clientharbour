import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, qs } from "../api/client";
import { useDashboard, useMe, useSettings } from "../api/hooks";
import type { Dashboard, WeeklyInsight } from "../api/types";
import DateRange, { defaultRange, type Range } from "../components/DateRange";
import Filters, { useLeadFilterState } from "../components/Filters";
import { errorToast, PageHeader, Section, Spinner, Stat, toast } from "../components/ui";
import { money, num, pct } from "../lib/format";
import { useChartColors } from "../lib/theme";


export default function DashboardPage() {
  const { data: settings } = useSettings();
  const { data: me } = useMe();
  const [range, setRange] = useState<Range>(defaultRange());
  const [filters, setFilters] = useLeadFilterState();
  const { data, isLoading, isFetching } = useDashboard({ ...range, rep_id: filters.rep_id, source: filters.source });
  const privileged = me?.role === "admin" || me?.role === "manager";
  const { c1: SERIES_1, c2: SERIES_2 } = useChartColors();

  if (!settings || isLoading || !data) return <Spinner />;
  const s = data.setters.total;
  const c = data.closers.total;
  const m = data.money;
  const lagLeak = (s.booking_lag_days ?? 0) > settings.booking_lag_days;

  return (
    <div className={isFetching ? "opacity-80 transition" : ""}>
      <PageHeader title="Dashboard" subtitle={privileged ? "Whole team, unless you pick a rep" : "Your numbers"} />
      <div className="card mb-5 flex flex-wrap items-center gap-2 p-3">
        <DateRange value={range} onChange={setRange} />
        <span className="hidden h-6 w-px bg-slate-200 md:block" />
        <Filters value={filters} onChange={setFilters} showFlagged={false} showSearch={false} className="" />
      </div>

      <Leaks d={data} lagLimit={settings.booking_lag_days} agingDays={settings.aging_days} depositDays={settings.deposit_unpaid_days} />

      <Section title="Money">
        <GoalBar d={data} privileged={privileged} month={range.date_to.slice(0, 7)} repId={filters.rep_id || null} />
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <Stat label="Closed won revenue" value={money(m.revenue_generated)} sub={`${m.total_sales} deals won`} icon="coins" />
          <Stat label="Cash collected" value={money(m.cash_collected)} icon="coins" />
          <Stat label="Deposits" value={money(m.deposits_total)} sub={`${m.deposits_count} deposits`} icon="file" />
          <Stat label="Deposit → paid in full" value={pct(m.deposit_to_pif_rate)} sub={`avg ${num(m.avg_days_to_collect, 1)} days to collect`} icon="clock" />
          <Stat label="Refunds / clawbacks" value={money(m.refunds_total)} icon="trend" />
          <Stat label="Net revenue" value={money(m.net_revenue)} icon="target" />
        </div>
        <div className="card mt-3 p-3">
          <div className="mb-1 text-sm font-medium">Closed won revenue and cash collected</div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.trend} barGap={2} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#e2e8f0" strokeOpacity={0.6} />
                <XAxis dataKey="period" tickLine={false} axisLine={{ stroke: "#e2e8f0" }} tick={{ fontSize: 11, fill: "#64748b" }} tickFormatter={shortPeriod} minTickGap={16} />
                <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} tickFormatter={(v: number) => money(v, { compact: true })} width={64} />
                <Tooltip formatter={(v) => money(Number(v))} labelFormatter={(l) => shortPeriod(String(l))} cursor={{ fill: "rgb(148 163 184 / 0.12)" }} />
                <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} formatter={(v) => <span style={{ color: "#334155" }}>{v}</span>} />
                <Bar dataKey="revenue" name="Closed won revenue" fill={SERIES_1} radius={[4, 4, 0, 0]} maxBarSize={22} />
                <Bar dataKey="cash" name="Cash collected" fill={SERIES_2} radius={[4, 4, 0, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </Section>

      <Section title="Setters">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          <Stat label="Dials / DMs" value={num(s.dials)} icon="phone" />
          <Stat label="Conversations" value={num(s.conversations)} icon="chat" />
          <Stat label="Conv. → booked" value={pct(s.conversation_to_booked)} sub={`${s.booked} booked`} />
          <Stat label="Speed to lead" value={s.speed_to_lead_minutes === null ? "n/a" : `${num(s.speed_to_lead_minutes)} min`} />
          <Stat label="Booking lag" value={s.booking_lag_days === null ? "n/a" : `${num(s.booking_lag_days, 1)} d`} danger={lagLeak} sub={lagLeak ? `over ${settings.booking_lag_days} days` : undefined} />
          <Stat label="Show-up rate" value={pct(s.show_up_rate)} sub={`${s.calls_taken} of ${s.calls_scheduled} scheduled`} />
          <Stat label="No-shows / cancels" value={`${s.no_shows} / ${s.cancels}`} />
          <Stat label="DQ rate" value={pct(s.dq_rate)} sub={`${s.dq} of ${s.meetings_set} set`} />
        </div>
        <Table
          rows={data.setters.rows}
          cols={[
            ["Setter", (r) => r.name],
            ["Dials", (r) => num(r.dials)],
            ["Convos", (r) => num(r.conversations)],
            ["Booked", (r) => r.booked],
            ["Conv→Booked", (r) => pct(r.conversation_to_booked)],
            ["Speed (min)", (r) => num(r.speed_to_lead_minutes)],
            ["Lag (d)", (r) => <span className={(r.booking_lag_days ?? 0) > settings.booking_lag_days ? "font-medium text-red-700" : ""}>{num(r.booking_lag_days, 1)}</span>],
            ["Scheduled", (r) => r.calls_scheduled],
            ["Taken", (r) => r.calls_taken],
            ["Declines", (r) => r.declines],
            ["Cancels", (r) => r.cancels],
            ["No-shows", (r) => r.no_shows],
            ["Show %", (r) => pct(r.show_up_rate)],
            ["DQ %", (r) => pct(r.dq_rate)],
          ]}
        />
      </Section>

      <Section title="Closers">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          <Stat label="Calls taken" value={c.calls_taken} icon="phone" />
          <Stat label="Offer rate" value={pct(c.offer_rate)} sub={`${c.offers_made} offers`} />
          <Stat label="Win rate" value={pct(c.close_rate)} sub="deals won / calls taken" />
          <Stat label="Win rate on offers" value={pct(c.close_rate_on_offers)} />
          <Stat label="1-call vs follow-up" value={`${c.one_call_sales} / ${c.follow_up_sales}`} sub="deals won" />
          <Stat label="Avg deal size" value={money(c.avg_deal_size)} />
          <Stat label="Revenue per call" value={money(c.revenue_per_call)} />
          <Stat label="Stalled follow-ups" value={data.closers.follow_up_aging} danger={data.closers.follow_up_aging > 0} sub={`not contacted in ${settings.aging_days}+ days`} />
        </div>
        <div className="mt-3 grid gap-3 lg:grid-cols-[2fr_1fr]">
          <Table
            rows={data.closers.rows}
            cols={[
              ["Closer", (r) => r.name],
              ["Taken", (r) => r.calls_taken],
              ["Offers", (r) => r.offers_made],
              ["Offer %", (r) => pct(r.offer_rate)],
              ["Won", (r) => r.sales],
              ["Win %", (r) => pct(r.close_rate)],
              ["Win % on offers", (r) => pct(r.close_rate_on_offers)],
              ["1-call", (r) => r.one_call_sales],
              ["Follow-up", (r) => r.follow_up_sales],
              ["Revenue", (r) => money(r.revenue)],
              ["Avg deal", (r) => money(r.avg_deal_size)],
              ["RPC", (r) => money(r.revenue_per_call)],
            ]}
          />
          <div className="card p-3">
            <div className="mb-1 text-sm font-medium">Closed lost reasons</div>
            {data.loss_reasons.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">No closed lost deals in this range.</p>
            ) : (
              <div style={{ height: Math.max(120, data.loss_reasons.length * 34) }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.loss_reasons} layout="vertical" margin={{ top: 0, right: 28, left: 0, bottom: 0 }} barCategoryGap={4}>
                    <XAxis type="number" hide allowDecimals={false} />
                    <YAxis type="category" dataKey="reason" width={110} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "#334155" }} />
                    <Tooltip formatter={(v) => [`${v} leads`, "Lost"]} cursor={{ fill: "rgb(148 163 184 / 0.12)" }} />
                    <Bar dataKey="count" fill={SERIES_1} radius={[0, 4, 4, 0]} maxBarSize={20} label={{ position: "right", fontSize: 11, fill: "#334155" }} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      </Section>

      <Section title={privileged ? "Commissions (net of clawbacks)" : "Your commission (net of clawbacks)"}>
        {m.commissions.length === 0 ? (
          <p className="text-sm text-slate-500">No commission earned in this range.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {m.commissions.map((r) => (
              <Stat key={r.user_id} label={r.name} value={money(r.amount)} danger={r.amount < 0} />
            ))}
          </div>
        )}
      </Section>

      <WeeklyInsightCard repId={filters.rep_id} source={filters.source} />
    </div>
  );
}

function shortPeriod(p: string) {
  if (p.length === 7) return new Date(`${p}-01T00:00:00`).toLocaleDateString(undefined, { month: "short", year: "2-digit" });
  return new Date(`${p}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function Leaks({ d, lagLimit, agingDays, depositDays }: { d: Dashboard; lagLimit: number; agingDays: number; depositDays: number }) {
  const items = [
    d.leaks.booking_lag > 0 && `${d.leaks.booking_lag} upcoming meeting${d.leaks.booking_lag > 1 ? "s" : ""} booked more than ${lagLimit} days out`,
    d.leaks.aging > 0 && `${d.leaks.aging} follow-up${d.leaks.aging > 1 ? "s" : ""} not contacted in ${agingDays}+ days`,
    d.leaks.deposit_unpaid > 0 && `${d.leaks.deposit_unpaid} deposit${d.leaks.deposit_unpaid > 1 ? "s" : ""} not paid in full after ${depositDays}+ days`,
  ].filter(Boolean) as string[];
  if (!items.length) return null;
  return (
    <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
      <div className="font-semibold">⚠ At-risk deals right now</div>
      <ul className="mt-1 list-disc pl-5">
        {items.map((i) => (
          <li key={i}>{i}</li>
        ))}
      </ul>
      <a href="/leads?flagged=1" className="mt-1 inline-block font-medium underline">
        See at-risk deals
      </a>
    </div>
  );
}

function GoalBar({ d, privileged, month, repId }: { d: Dashboard; privileged: boolean; month: string; repId: number | null }) {
  const m = d.money;
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [amount, setAmount] = useState("");
  const done = Math.min(1, m.goal_completion ?? 0);

  async function save() {
    try {
      await api("/goals", { method: "PUT", body: { month, amount: Number(amount), user_id: repId } });
      toast(`${repId ? "Rep" : "Team"} quota for ${month} saved`);
      setEditing(false);
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["forecast"] });
    } catch (e) {
      errorToast(e);
    }
  }

  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="text-xs font-medium text-slate-500">Quota attainment (net revenue)</div>
          <div className="text-2xl font-semibold tabular-nums">
            {money(m.net_revenue)}
            {m.revenue_goal !== null && <span className="text-base font-normal text-slate-500"> of {money(m.revenue_goal)}</span>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {m.goal_completion !== null && <span className="text-lg font-semibold tabular-nums text-harbour-800">{pct(m.goal_completion)}</span>}
          {privileged &&
            (editing ? (
              <span className="flex items-center gap-1">
                <input type="number" min="0" className="w-32" placeholder={`Quota ${month}`} value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus />
                <button className="btn-primary" onClick={save} disabled={!amount}>
                  Save
                </button>
              </span>
            ) : (
              <button className="btn-secondary" onClick={() => setEditing(true)}>
                Edit quota
              </button>
            ))}
        </div>
      </div>
      {m.revenue_goal !== null ? (
        <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={Math.round(done * 100)} aria-valuemin={0} aria-valuemax={100}>
          <div className="h-full rounded-full bg-harbour-600" style={{ width: `${done * 100}%` }} />
        </div>
      ) : (
        <p className="mt-2 text-xs text-slate-500">Set a quota for every month in the range to see attainment.</p>
      )}
    </div>
  );
}

function Table<T>({ rows, cols }: { rows: T[]; cols: [string, (r: T) => ReactNode][] }) {
  if (!rows.length) return null;
  return (
    <div className="card scroll-thin mt-3 overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-harbour-50/60 text-xs text-slate-600">
            {cols.map(([h], i) => (
              <th key={h} className={`whitespace-nowrap px-3 py-2 font-medium ${i === 0 ? "text-left" : "text-right"}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r, i) => (
            <tr key={i}>
              {cols.map(([h, f], j) => (
                <td key={h} className={`whitespace-nowrap px-3 py-2 ${j === 0 ? "font-medium" : "text-right tabular-nums"}`}>
                  {f(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function WeeklyInsightCard({ repId, source }: { repId: number | ""; source: string }) {
  const [enabled, setEnabled] = useState(false);
  const { data, isFetching, refetch } = useQuery({
    queryKey: ["weekly-insight", repId, source],
    queryFn: () => api<WeeklyInsight>(`/ai/weekly-insight${qs({ rep_id: repId, source })}`),
    enabled,
    staleTime: 5 * 60_000,
  });
  return (
    <Section title="Weekly insight">
      <div className="card p-4">
        {!enabled ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-600">A plain-language read of this week vs last week: what changed, the biggest risk, and one action.</p>
            <button className="btn-primary" onClick={() => setEnabled(true)}>
              Generate insight
            </button>
          </div>
        ) : isFetching || !data ? (
          <Spinner />
        ) : (
          <>
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {data.bullets.map((b, i) => (
                <li key={i}>{b}</li>
              ))}
            </ul>
            <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
              <span>
                {data.provider === "off"
                  ? "Rule-based summary (AI is off). Only aggregated numbers are ever sent to an AI provider."
                  : `Written by ${data.provider === "ollama" ? "your local Ollama model" : "Claude"} from aggregated numbers only.`}
                {data.error && ` (AI failed, showing rule-based summary: ${data.error})`}
              </span>
              <button className="btn-ghost" onClick={() => refetch()}>
                Refresh
              </button>
            </div>
          </>
        )}
      </div>
    </Section>
  );
}
