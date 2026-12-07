import { useState } from "react";
import { useForecast, useMe, useSettings, useUsers } from "../api/hooks";
import type { Forecast } from "../api/types";
import { PageHeader, Section, Spinner, Stat } from "../components/ui";
import { money, num, pct } from "../lib/format";

const INPUT_LABELS: Record<keyof Forecast["inputs"], [string, "pct" | "money"]> = {
  show_rate: ["Show-up rate", "pct"],
  offer_rate: ["Offer rate", "pct"],
  close_on_offer_rate: ["Close rate on offers", "pct"],
  follow_up_close_rate: ["Follow-up close rate", "pct"],
  avg_deal_size: ["Average deal size", "money"],
  upfront_cash_ratio: ["Cash collected within 30 days of a sale", "pct"],
  balance_collection_rate: ["Open balances collected this month", "pct"],
};

export default function ForecastPage() {
  const { data: me } = useMe();
  const { data: users } = useUsers();
  const { data: settings } = useSettings();
  const [repId, setRepId] = useState<number | "">("");
  const [source, setSource] = useState("");
  const { data: f, isLoading } = useForecast({ rep_id: repId, source });
  const privileged = me?.role === "admin" || me?.role === "manager";

  if (isLoading || !f || !settings) return <Spinner />;
  const monthName = new Date(`${f.month}-01T00:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" });

  return (
    <>
      <PageHeader title="Forecast" subtitle={`End of ${monthName} · ${f.days_left} days left`} />
      <div className="mb-4 flex flex-wrap gap-2">
        {privileged && (
          <select aria-label="Rep" value={repId} onChange={(e) => setRepId(e.target.value ? Number(e.target.value) : "")}>
            <option value="">Whole team</option>
            {users?.filter((u) => u.role === "setter" || u.role === "closer").map((u) => (
              <option key={u.id} value={u.id}>{u.full_name}</option>
            ))}
          </select>
        )}
        <select aria-label="Source" value={source} onChange={(e) => setSource(e.target.value)}>
          <option value="">All sources</option>
          {settings.sources.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {(["worst", "expected", "best"] as const).map((k) => {
          const sc = f.scenarios[k];
          const highlight = k === "expected";
          const belowGoal = f.goal !== null && sc.revenue < f.goal;
          return (
            <div key={k} className={`card p-4 ${highlight ? "border-harbour-300 ring-2 ring-harbour-100" : ""}`}>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{k} case</div>
              <div className="mt-2 text-2xl font-semibold tabular-nums">{money(sc.revenue)}</div>
              <div className="text-xs text-slate-500">revenue</div>
              <div className="mt-2 text-lg font-semibold tabular-nums">{money(sc.cash)}</div>
              <div className="text-xs text-slate-500">cash</div>
              <div className="mt-3 flex items-center justify-between text-sm">
                <span className="text-slate-500">≈ {num(sc.expected_new_sales, 1)} more sales</span>
                {sc.goal_completion !== null && (
                  <span className={`font-medium ${belowGoal && k !== "best" ? "text-red-700" : "text-emerald-700"}`}>{pct(sc.goal_completion)} of goal</span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="h-6" />
      <Section title="Where it comes from">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <Stat label="Revenue so far" value={money(f.month_to_date.revenue)} />
          <Stat label="Cash so far" value={money(f.month_to_date.cash)} />
          <Stat label="Meetings left this month" value={f.pipeline.meetings_scheduled_rest_of_month} />
          <Stat label="Open follow-ups" value={f.pipeline.open_follow_ups} />
          <Stat label="Open balances" value={money(f.pipeline.open_balance)} />
        </div>
      </Section>

      <Section title="Rates used">
        {!f.uses_history && (
          <p className="mb-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Only {f.history_calls} resolved calls in the last {settings.projection_history_days} days (needs {f.min_calls_for_history}), so default rates are used.
            Admins can change the defaults in Settings → Forecast.
          </p>
        )}
        <div className="card divide-y divide-slate-100">
          {(Object.keys(INPUT_LABELS) as (keyof Forecast["inputs"])[]).map((k) => {
            const [label, kind] = INPUT_LABELS[k];
            const inp = f.inputs[k];
            return (
              <div key={k} className="flex items-center justify-between px-3 py-2 text-sm">
                <span>{label}</span>
                <span className="flex items-center gap-2">
                  <span className="font-medium tabular-nums">{kind === "pct" ? pct(inp.value) : money(inp.value)}</span>
                  <span className={`chip ${inp.source === "history" ? "bg-harbour-50 text-harbour-800" : "bg-slate-100 text-slate-600"}`}>{inp.source}</span>
                </span>
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-xs leading-relaxed text-slate-500">
          Expected revenue = revenue so far + (meetings left × show rate × offer rate × close rate on offers + open follow-ups × follow-up close rate) × average deal size.
          Cash adds the upfront share of new sales and the share of open balances expected this month. Best and worst cases move the conversion and collection rates up or down
          by {settings.projection_spread_pct}%.
        </p>
      </Section>
    </>
  );
}
