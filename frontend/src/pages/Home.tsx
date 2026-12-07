import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useHome, useMe, useMyDay, useSettings } from "../api/hooks";
import type { HomeSnapshot, KpiValue, Lead } from "../api/types";
import { useOpenLead } from "../components/drawer";
import Icon from "../components/Icon";
import QuickAdd from "../components/QuickAdd";
import { Empty, FlagPills, Spinner } from "../components/ui";
import { dateShort, initials, money, num, parseUtc, pct, relative, ROLE_LABELS, timeOnly } from "../lib/format";

/* ------------------------------------------------------------------ page */

export default function HomePage() {
  const { data: me } = useMe();
  const { data: settings } = useSettings();
  const { data: home, isLoading } = useHome();
  const { data: day } = useMyDay();
  const openLead = useOpenLead();
  const [adding, setAdding] = useState(false);

  if (isLoading || !home || !settings || !me || !day) return <Spinner />;
  const privileged = home.scope === "team";

  return (
    <>
      <ProfileHero home={home} meetingsToday={day.meetings_today.length} atRisk={day.flagged.length} onCreate={() => setAdding(true)} />
      <KpiStrip home={home} />

      <div className="mt-6 grid items-start gap-6 xl:grid-cols-3">
        <Card title="Pipeline by stage" icon="board" right={<span className="text-sm text-slate-500">{money(home.kpis.open_pipeline.value)} open</span>} className="xl:col-span-2">
          <PipelineBars stages={home.pipeline} />
        </Card>
        <Card title="Today's meetings" icon="calendar" count={day.meetings_today.length}>
          {day.meetings_today.length === 0 ? (
            <Empty>No meetings today.</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {day.meetings_today.map(({ meeting, lead }) => (
                <li key={meeting.id}>
                  <button onClick={() => openLead(lead.id)} className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-harbour-50/40">
                    <span className="w-16 shrink-0 rounded-lg bg-harbour-50 py-1.5 text-center text-sm font-semibold tabular-nums text-harbour-800">{timeOnly(meeting.scheduled_for)}</span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{lead.name}</span>
                      <span className="block truncate text-xs text-slate-500">{lead.company ?? lead.source ?? ""} · with {lead.closer_name ?? "no closer"}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-2 xl:grid-cols-3">
        <NeedsAttention uncontacted={day.uncontacted} followUps={day.follow_ups_due} onOpen={openLead} />
        <Card title="At-risk deals" icon="alert" count={day.flagged.length} danger={day.flagged.length > 0}
          right={day.flagged.length > 6 ? <Link to="/leads?flagged=1" className="text-sm font-medium text-red-700 hover:underline">See all</Link> : undefined}>
          {day.flagged.length === 0 ? (
            <Empty>Nothing at risk. Nice work.</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {day.flagged.slice(0, 6).map((l) => (
                <li key={l.id}>
                  <button onClick={() => openLead(l.id)} className="w-full py-2.5 text-left hover:bg-red-50/40">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium">{l.name}</span>
                      {l.deal_value !== null && <span className="text-xs font-semibold tabular-nums text-slate-600">{money(l.deal_value)}</span>}
                    </div>
                    <div className="mt-1"><FlagPills flags={l.flags} /></div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Key deals" icon="target" right={<Link to="/board" className="text-sm font-medium text-harbour-700 hover:underline">Pipeline</Link>}>
          {home.key_deals.length === 0 ? (
            <Empty>No open deals with an amount yet.</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {home.key_deals.map((d) => (
                <li key={d.id}>
                  <button onClick={() => openLead(d.id)} className="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-harbour-50/40">
                    <span className="min-w-0">
                      <span className="flex items-center gap-1.5 truncate text-sm font-medium">
                        {d.at_risk && <span className="h-2 w-2 shrink-0 rounded-full bg-red-500" title={d.reasons.join(", ")} />}
                        {d.name}
                      </span>
                      <span className="block truncate text-xs text-slate-500">
                        {settings.status_labels[d.status]}
                        {d.next_meeting ? ` · meeting ${dateShort(d.next_meeting)}` : d.last_contacted ? ` · contacted ${relative(d.last_contacted)}` : ""}
                      </span>
                    </span>
                    <span className="text-sm font-semibold tabular-nums">{money(d.amount)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="mt-6 grid items-start gap-6 xl:grid-cols-3">
        <Card title="Recent activity" icon="clock" className="xl:col-span-2">
          <ActivityFeed items={home.recent_activity} onOpen={openLead} />
        </Card>
        <div className="flex flex-col gap-6">
          <PathToQuota home={home} />
          {privileged && home.leaderboard && <Leaderboard board={home.leaderboard} />}
        </div>
      </div>

      <QuickAdd open={adding} onClose={() => setAdding(false)} onCreated={openLead} />
    </>
  );
}

/* ------------------------------------------------------------------ profile hero */

function ProfileHero({ home, meetingsToday, atRisk, onCreate }: { home: HomeSnapshot; meetingsToday: number; atRisk: number; onCreate: () => void }) {
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const p = home.performance;
  const monthName = parseUtc(`${home.period.to}T12:00:00`)?.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  const attainment = p.quota_attainment ?? 0;

  return (
    <section className="hero relative overflow-hidden rounded-2xl p-5 text-white shadow-sm md:p-7">
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full bg-white/10 blur-2xl" />
      <div className="relative grid gap-6 lg:grid-cols-[1fr_auto] lg:items-center">
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-4">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-lg font-semibold ring-1 ring-white/25">
              {initials(home.user.full_name)}
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-semibold tracking-tight md:text-3xl">
                {greeting}, {home.user.full_name.split(" ")[0]}
              </h1>
              <p className="text-sm text-white/80">
                {ROLE_LABELS[home.user.role]} · {home.scope === "team" ? "Team view" : "Your deals"} · {monthName} · {home.period.days_left} days left
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            <HeroPill icon="calendar">{meetingsToday} meeting{meetingsToday === 1 ? "" : "s"} today</HeroPill>
            <HeroPill icon="alert">{num(atRisk)} at-risk deals</HeroPill>
            <HeroPill icon="board">{num(home.kpis.open_pipeline.count ?? 0)} open deals</HeroPill>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn bg-white text-harbour-800 shadow-sm hover:bg-white/90" onClick={onCreate}>
              + Create lead
            </button>
            {home.user.role === "setter" && (
              <Link to="/activity" className="btn border border-white/30 bg-white/10 text-white hover:bg-white/20">
                Log activities
              </Link>
            )}
            <Link to="/board" className="btn border border-white/30 bg-white/10 text-white hover:bg-white/20">
              Open pipeline
            </Link>
          </div>
        </div>

        <div className="flex items-center gap-5 rounded-2xl bg-black/10 p-4 ring-1 ring-white/15 backdrop-blur-sm">
          <QuotaRing value={attainment} hasQuota={p.quota !== null} />
          <div className="min-w-0">
            <div className="text-xs uppercase tracking-wider text-white/70">{home.scope === "team" ? "Team performance" : "Your performance"}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{money(p.net_revenue)}</div>
            <div className="text-sm text-white/80">{p.quota !== null ? `of ${money(p.quota)} quota` : "No quota set this month"}</div>
            {p.on_track !== null && (
              <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-xs font-medium">
                <span className={`h-2 w-2 rounded-full ${p.on_track ? "bg-emerald-300" : "bg-amber-300"}`} />
                {p.on_track ? "On track" : "Behind pace"} · most likely {money(p.most_likely, { compact: true })}
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function HeroPill({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 ring-1 ring-white/15">
      <Icon name={icon} className="h-3.5 w-3.5" />
      {children}
    </span>
  );
}

function QuotaRing({ value, hasQuota }: { value: number; hasQuota: boolean }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const shown = Math.min(value, 1);
  return (
    <div className="relative h-28 w-28 shrink-0" role="img" aria-label={hasQuota ? `${Math.round(value * 100)}% of quota` : "No quota"}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
        <circle cx="50" cy="50" r={r} fill="none" stroke="rgb(255 255 255 / 0.18)" strokeWidth="9" />
        {hasQuota && (
          <circle cx="50" cy="50" r={r} fill="none" stroke="white" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${shown * c} ${c}`} />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-semibold tabular-nums">{hasQuota ? pct(value) : "n/a"}</span>
        <span className="text-[10px] uppercase tracking-wider text-white/70">attained</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ KPIs */

type KpiDef = { key: keyof HomeSnapshot["kpis"]; label: string; icon: string; kind: "money" | "num" | "pct" | "minutes"; lowerIsBetter?: boolean };

const KPI_SETS: Record<"team" | "closer" | "setter", KpiDef[]> = {
  team: [
    { key: "closed_won", label: "Closed won", icon: "coins", kind: "money" },
    { key: "cash_collected", label: "Cash collected", icon: "coins", kind: "money" },
    { key: "open_pipeline", label: "Open pipeline", icon: "board", kind: "money" },
    { key: "win_rate", label: "Win rate", icon: "target", kind: "pct" },
    { key: "show_rate", label: "Show-up rate", icon: "users", kind: "pct" },
    { key: "meetings_booked", label: "Meetings booked", icon: "calendar", kind: "num" },
  ],
  closer: [
    { key: "closed_won", label: "Closed won", icon: "coins", kind: "money" },
    { key: "deals_won", label: "Deals won", icon: "check", kind: "num" },
    { key: "win_rate", label: "Win rate", icon: "target", kind: "pct" },
    { key: "calls_taken", label: "Calls taken", icon: "phone", kind: "num" },
    { key: "avg_deal_size", label: "Avg deal size", icon: "chart", kind: "money" },
    { key: "commission", label: "Commission earned", icon: "sparkle", kind: "money" },
  ],
  setter: [
    { key: "meetings_booked", label: "Meetings booked", icon: "calendar", kind: "num" },
    { key: "show_rate", label: "Show-up rate", icon: "users", kind: "pct" },
    { key: "speed_to_lead", label: "Speed to lead", icon: "clock", kind: "minutes", lowerIsBetter: true },
    { key: "conversation_to_booked", label: "Conversation to booked", icon: "chat", kind: "pct" },
    { key: "closed_won", label: "Closed won (your leads)", icon: "coins", kind: "money" },
    { key: "commission", label: "Commission earned", icon: "sparkle", kind: "money" },
  ],
};

function fmt(kind: KpiDef["kind"], v: number | null | undefined) {
  if (v === null || v === undefined) return "n/a";
  if (kind === "money") return money(v);
  if (kind === "pct") return pct(v);
  if (kind === "minutes") return `${num(v)} min`;
  return num(v);
}

function Delta({ def, k }: { def: KpiDef; k: KpiValue }) {
  let text: string | null = null;
  let good = true;
  if (k.delta !== undefined && k.delta !== null) {
    text = `${k.delta >= 0 ? "▲" : "▼"} ${Math.abs(k.delta * 100).toFixed(0)}%`;
    good = k.delta >= 0;
  } else if (k.prev !== undefined && k.prev !== null && k.value !== null) {
    const diff = k.value - k.prev;
    good = def.lowerIsBetter ? diff <= 0 : diff >= 0;
    text = def.kind === "pct" ? `${diff >= 0 ? "▲" : "▼"} ${Math.abs(diff * 100).toFixed(0)} pts` : `${diff >= 0 ? "▲" : "▼"} ${fmt(def.kind, Math.abs(diff))}`;
  }
  if (!text) return <span className="text-xs text-slate-400">this month</span>;
  return (
    <span className={`text-xs font-medium ${good ? "text-emerald-700" : "text-amber-700"}`} title="Compared with the same days last month">
      {text} <span className="font-normal text-slate-400">vs last month</span>
    </span>
  );
}

function KpiStrip({ home }: { home: HomeSnapshot }) {
  const set = home.scope === "team" ? KPI_SETS.team : home.user.role === "setter" ? KPI_SETS.setter : KPI_SETS.closer;
  return (
    <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {set.map((def) => {
        const k = home.kpis[def.key];
        return (
          <div key={def.key} className="card p-3.5">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-medium text-slate-500">{def.label}</span>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-harbour-50 text-harbour-700">
                <Icon name={def.icon} className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-1 text-xl font-semibold tabular-nums">{fmt(def.kind, k.value)}</div>
            <div className="mt-0.5">
              <Delta def={def} k={k} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ cards */

function Card({
  title,
  icon,
  count,
  right,
  danger,
  className = "",
  children,
}: {
  title: string;
  icon: string;
  count?: number;
  right?: ReactNode;
  danger?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`card p-4 ${className}`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${danger ? "bg-red-50 text-red-700" : "bg-harbour-50 text-harbour-700"}`}>
            <Icon name={icon} className="h-4 w-4" />
          </span>
          <h2 className={`text-sm font-semibold ${danger ? "text-red-700" : ""}`}>{title}</h2>
          {count !== undefined && <span className={`chip ${danger ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-600"}`}>{count}</span>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

function PipelineBars({ stages }: { stages: HomeSnapshot["pipeline"] }) {
  const max = Math.max(1, ...stages.map((s) => s.amount));
  return (
    <div className="flex flex-col gap-3 pt-1">
      {stages.map((s) => (
        <Link key={s.status} to="/board" className="group grid grid-cols-[minmax(110px,160px)_1fr_auto] items-center gap-3">
          <span className="truncate text-sm text-slate-700 group-hover:text-harbour-800">
            {s.label} <span className="text-slate-400">· {s.count}</span>
          </span>
          <span className="h-3 overflow-hidden rounded-full bg-slate-100">
            <span className="block h-full rounded-full bg-harbour-500 transition-all group-hover:bg-harbour-600" style={{ width: `${(s.amount / max) * 100}%` }} />
          </span>
          <span className="w-20 text-right text-sm font-semibold tabular-nums">{money(s.amount, { compact: true })}</span>
        </Link>
      ))}
      <p className="text-xs text-slate-400">Amount of open deals in each stage. Deals without an amount count but add nothing.</p>
    </div>
  );
}

function NeedsAttention({ uncontacted, followUps, onOpen }: { uncontacted: Lead[]; followUps: Lead[]; onOpen: (id: number) => void }) {
  const [tab, setTab] = useState<"new" | "follow">(uncontacted.length ? "new" : "follow");
  const list = tab === "new" ? uncontacted : followUps;
  return (
    <Card title="Needs attention" icon="sparkle" count={uncontacted.length + followUps.length}>
      <div className="mb-2 flex gap-1 rounded-lg bg-slate-100 p-1 text-sm">
        {(
          [
            ["new", `Not contacted (${uncontacted.length})`],
            ["follow", `Follow-ups due (${followUps.length})`],
          ] as const
        ).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)} className={`flex-1 rounded-md px-2 py-1.5 ${tab === k ? "bg-surface font-medium shadow-sm" : "text-slate-500"}`}>
            {label}
          </button>
        ))}
      </div>
      {list.length === 0 ? (
        <Empty>{tab === "new" ? "Every new lead has been contacted." : "All follow-ups are fresh."}</Empty>
      ) : (
        <ul className="divide-y divide-slate-100">
          {list.slice(0, 6).map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-2 py-2.5">
              <button onClick={() => onOpen(l.id)} className="min-w-0 text-left">
                <span className="block truncate text-sm font-medium hover:text-harbour-800">{l.name}</span>
                <span className={`block truncate text-xs ${l.flags.aging ? "font-medium text-red-700" : "text-slate-500"}`}>
                  {tab === "new" ? `${l.source ?? "No lead source"} · came in ${relative(l.created_at)}` : `Last contacted ${relative(l.last_touch_at)}`}
                </span>
              </button>
              {l.phone && (
                <a href={`tel:${l.phone}`} className="btn-secondary min-h-9 shrink-0 px-2.5 text-xs">
                  <Icon name="phone" className="h-3.5 w-3.5" /> Call
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const KIND_LABEL: Record<string, string> = {
  call: "logged a call",
  dm: "sent a DM",
  email: "logged an email",
  note: "added a note",
  status_change: "updated the stage",
  ai: "used AI assist",
};

function ActivityFeed({ items, onOpen }: { items: HomeSnapshot["recent_activity"]; onOpen: (id: number) => void }) {
  if (!items.length) return <Empty>No activity yet.</Empty>;
  return (
    <ol className="relative ml-1 border-l border-slate-200">
      {items.map((a) => (
        <li key={a.id} className="mb-3 ml-4 last:mb-0">
          <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-surface bg-harbour-500" />
          <div className="text-sm">
            <span className="font-medium">{a.user_name ?? "Someone"}</span> {KIND_LABEL[a.kind] ?? a.kind} on{" "}
            <button onClick={() => onOpen(a.lead_id)} className="font-medium text-harbour-700 hover:underline">
              {a.lead_name ?? "a lead"}
            </button>
            <span className="text-slate-400"> · {relative(a.created_at)}</span>
          </div>
          {a.body && <div className="truncate text-xs text-slate-500">{a.body}</div>}
        </li>
      ))}
    </ol>
  );
}

function PathToQuota({ home }: { home: HomeSnapshot }) {
  const p = home.performance;
  const avg = home.kpis.avg_deal_size.value;
  const days = Math.max(home.period.days_left, 1);
  return (
    <Card title="Path to quota" icon="trend">
      {p.quota === null ? (
        <p className="text-sm text-slate-500">
          No quota for this month yet.{home.scope === "team" && " Set team and rep quotas in Settings → Quotas."}
        </p>
      ) : p.gap_to_quota === 0 ? (
        <p className="text-sm font-medium text-emerald-700">Quota reached. Everything from here is upside.</p>
      ) : (
        <div className="flex flex-col gap-2 text-sm">
          <Row label="Still needed" value={money(p.gap_to_quota)} strong />
          <Row label="Per day left" value={money((p.gap_to_quota ?? 0) / days)} />
          {avg ? <Row label="Deals at your average size" value={`≈ ${Math.ceil((p.gap_to_quota ?? 0) / avg)}`} /> : null}
          <div className="mt-1 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2 text-center text-xs">
            <div><div className="text-slate-500">Commit</div><div className="font-semibold tabular-nums">{money(p.commit, { compact: true })}</div></div>
            <div><div className="text-slate-500">Most likely</div><div className="font-semibold tabular-nums">{money(p.most_likely, { compact: true })}</div></div>
            <div><div className="text-slate-500">Best case</div><div className="font-semibold tabular-nums">{money(p.best_case, { compact: true })}</div></div>
          </div>
          <Link to="/forecast" className="text-xs font-medium text-harbour-700 hover:underline">How the forecast works</Link>
        </div>
      )}
    </Card>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-slate-500">{label}</span>
      <span className={`tabular-nums ${strong ? "text-base font-semibold" : "font-medium"}`}>{value}</span>
    </div>
  );
}

function Leaderboard({ board }: { board: NonNullable<HomeSnapshot["leaderboard"]> }) {
  const [tab, setTab] = useState<"closers" | "setters">("closers");
  const medal = (i: number) => ["bg-amber-100 text-amber-800", "bg-slate-200 text-slate-700", "bg-orange-100 text-orange-800"][i] ?? "bg-slate-100 text-slate-500";
  return (
    <Card title="Leaderboard" icon="users">
      <div className="mb-2 flex gap-1 rounded-lg bg-slate-100 p-1 text-sm">
        {(["closers", "setters"] as const).map((k) => (
          <button key={k} onClick={() => setTab(k)} className={`flex-1 rounded-md px-2 py-1.5 capitalize ${tab === k ? "bg-surface font-medium shadow-sm" : "text-slate-500"}`}>
            {k}
          </button>
        ))}
      </div>
      <ol className="divide-y divide-slate-100">
        {(tab === "closers" ? board.closers : board.setters).map((r, i) => (
          <li key={r.user_id} className="flex items-center gap-3 py-2">
            <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${medal(i)}`}>{i + 1}</span>
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{r.name}</span>
            {"revenue" in r ? (
              <span className="text-right text-sm tabular-nums">
                <span className="font-semibold">{money(r.revenue, { compact: true })}</span>
                <span className="ml-1 text-xs text-slate-500">{r.deals} won</span>
              </span>
            ) : (
              <span className="text-right text-sm tabular-nums">
                <span className="font-semibold">{r.booked}</span>
                <span className="ml-1 text-xs text-slate-500">booked · {pct(r.show_rate)} show</span>
              </span>
            )}
          </li>
        ))}
      </ol>
    </Card>
  );
}
