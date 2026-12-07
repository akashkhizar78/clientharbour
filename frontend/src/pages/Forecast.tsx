import { useState } from "react";
import { useForecast, useMe, useSettings, useUsers } from "../api/hooks";
import type { Forecast } from "../api/types";
import { PageHeader, Section, Spinner, Stat } from "../components/ui";
import { money, num, pct } from "../lib/format";

const INPUT_LABELS: Record<keyof Forecast["inputs"], [string, "pct" | "money"]> = {
  show_rate: ["Show-up rate", "pct"],
  offer_rate: ["Offer rate", "pct"],
  close_on_offer_rate: ["Win rate on offers", "pct"],
  follow_up_close_rate: ["Follow-up win rate", "pct"],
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

      <div className="grid gap-4 md:grid-cols-3">
        {(["worst", "expected", "best"] as const).map((k) => {
          const sc = f.scenarios[k];
          const hero = k === "expected";
          const belowGoal = f.goal !== null && sc.revenue < f.goal;
          return (
            <div key={k} className={hero ? "hero rounded-xl p-5 text-white shadow-md md:-my-2 md:py-7" : "card p-5"}>
              <div className={`text-xs font-semibold uppercase tracking-wider ${hero ? "text-white/80" : "text-slate-500"}`}>{k} case</div>
              <div className="mt-3 text-3xl font-semibold tabular-nums">{money(sc.revenue)}</div>
              <div className={`text-xs ${hero ? "text-white/75" : "text-slate-500"}`}>revenue by month end</div>
              <div className="mt-3 text-xl font-semibold tabular-nums">{money(sc.cash)}</div>
              <div className={`text-xs ${hero ? "text-white/75" : "text-slate-500"}`}>cash by month end</div>
              <div className={`mt-4 flex items-center justify-between border-t pt-3 text-sm ${hero ? "border-white/20" : "border-slate-100"}`}>
                <span className={hero ? "text-white/85" : "text-slate-500"}>≈ {num(sc.expected_new_sales, 1)} more deals</span>
                {sc.goal_completion !== null && (
                  <span className={`font-semibold ${hero ? "rounded-full bg-white/15 px-2 py-0.5" : belowGoal ? "text-red-700" : "text-emerald-700"}`}>
                    {pct(sc.goal_completion)} of quota
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-2">
        <Section title="Where it comes from">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-2 2xl:grid-cols-3">
            <Stat label="Closed won so far" value={money(f.month_to_date.revenue)} icon="coins" />
            <Stat label="Cash so far" value={money(f.month_to_date.cash)} icon="coins" />
            <Stat label="Meetings left this month" value={f.pipeline.meetings_scheduled_rest_of_month} icon="calendar" />
            <Stat label="Open deals in follow-up" value={f.pipeline.open_follow_ups} icon="users" />
            <Stat label="Open balances" value={money(f.pipeline.open_balance)} icon="clock" />
            {f.goal !== null && <Stat label="Quota this month" value={money(f.goal)} icon="target" />}
          </div>
          <p className="mt-4 text-xs leading-relaxed text-slate-500">
            Most likely revenue = closed won so far + (meetings left × show rate × offer rate × win rate on offers + open follow-up deals × follow-up win rate) × average deal size.
            Cash adds the upfront share of new sales and the share of open balances expected this month. Best case and Commit move the conversion and collection rates up or down
            by {settings.projection_spread_pct}%.
          </p>
        </Section>

        <Section title="Rates used">
          {!f.uses_history && (
            <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Only {f.history_calls} resolved calls in the last {settings.projection_history_days} days (needs {f.min_calls_for_history}), so default rates are used.
              Admins can change the defaults in Settings.
            </p>
          )}
          <div className="card divide-y divide-slate-100">
            {(Object.keys(INPUT_LABELS) as (keyof Forecast["inputs"])[]).map((k) => {
              const [label, kind] = INPUT_LABELS[k];
              const inp = f.inputs[k];
              return (
                <div key={k} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                  <span>{label}</span>
                  <span className="flex items-center gap-3">
                    {kind === "pct" && (
                      <span className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-slate-100 sm:block">
                        <span className="block h-full rounded-full bg-harbour-500" style={{ width: `${Math.min(100, inp.value * 100)}%` }} />
                      </span>
                    )}
                    <span className="w-16 text-right font-semibold tabular-nums">{kind === "pct" ? pct(inp.value) : money(inp.value)}</span>
                    <span className={`chip w-16 justify-center ${inp.source === "history" ? "bg-harbour-50 text-harbour-800" : "bg-slate-100 text-slate-600"}`}>{inp.source}</span>
                  </span>
                </div>
              );
            })}
          </div>
        </Section>
      </div>
    </>
  );
}
