import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useMe, useMyDay, useSettings } from "../api/hooks";
import type { Lead } from "../api/types";
import { useOpenLead } from "../components/drawer";
import QuickAdd from "../components/QuickAdd";
import { Empty, FlagPills, PageHeader, Spinner, StatusChip } from "../components/ui";
import { money, relative, timeOnly } from "../lib/format";

export default function MyDayPage() {
  const { data: me } = useMe();
  const { data: settings } = useSettings();
  const { data, isLoading } = useMyDay();
  const openLead = useOpenLead();
  const [adding, setAdding] = useState(false);

  if (isLoading || !data || !settings || !me) return <Spinner />;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const labels = settings.status_labels;

  return (
    <>
      <PageHeader
        title={`${greeting}, ${me.full_name.split(" ")[0]}`}
        subtitle={new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}
        actions={
          <>
            {me.role === "setter" && (
              <Link to="/activity" className="btn-secondary">
                ✎ Log today's dials
              </Link>
            )}
            <button className="btn-primary" onClick={() => setAdding(true)}>
              + Add lead
            </button>
          </>
        }
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <Block title="Meetings today" count={data.meetings_today.length}>
          {data.meetings_today.length === 0 ? (
            <Empty>No meetings today.</Empty>
          ) : (
            data.meetings_today.map(({ meeting, lead }) => (
              <Row key={meeting.id} lead={lead} onOpen={openLead} left={<span className="w-16 shrink-0 text-sm font-semibold tabular-nums">{timeOnly(meeting.scheduled_for)}</span>}>
                <span className="text-xs text-slate-500">with {lead.closer_name ?? "no closer"}</span>
              </Row>
            ))
          )}
        </Block>

        <Block title="Revenue leaks" count={data.flagged.length} danger>
          {data.flagged.length === 0 ? (
            <Empty>Nothing leaking. Nice.</Empty>
          ) : (
            data.flagged.slice(0, 12).map((l) => (
              <Row key={l.id} lead={l} onOpen={openLead}>
                <FlagPills flags={l.flags} />
              </Row>
            ))
          )}
          {data.flagged.length > 12 && (
            <Link to="/leads?flagged=1" className="block py-2 text-center text-sm font-medium text-red-700">
              See all {data.flagged.length}
            </Link>
          )}
        </Block>

        <Block title="Not contacted yet" count={data.uncontacted.length} hint="Speed to lead is ticking">
          {data.uncontacted.length === 0 ? (
            <Empty>Every new lead has been contacted.</Empty>
          ) : (
            data.uncontacted.slice(0, 10).map((l) => (
              <Row key={l.id} lead={l} onOpen={openLead}>
                <span className="text-xs text-slate-500">
                  {l.source ?? "No source"} · came in {relative(l.created_at)} {l.phone && <a href={`tel:${l.phone}`} onClick={(e) => e.stopPropagation()} className="ml-1 font-medium text-harbour-700">Call</a>}
                </span>
              </Row>
            ))
          )}
        </Block>

        <Block title="Follow-ups due" count={data.follow_ups_due.length} hint="No touch in 2+ days">
          {data.follow_ups_due.length === 0 ? (
            <Empty>All follow-ups are fresh.</Empty>
          ) : (
            data.follow_ups_due.slice(0, 10).map((l) => (
              <Row key={l.id} lead={l} onOpen={openLead}>
                <span className={`text-xs ${l.flags.aging ? "font-medium text-red-700" : "text-slate-500"}`}>
                  <StatusChip lead={l} labels={labels} /> last touch {relative(l.last_touch_at)}
                  {l.deal_value ? ` · ${money(l.deal_value)}` : ""}
                </span>
              </Row>
            ))
          )}
        </Block>
      </div>
      <QuickAdd open={adding} onClose={() => setAdding(false)} onCreated={openLead} />
    </>
  );
}

function Block({ title, count, children, danger, hint }: { title: string; count: number; children: ReactNode; danger?: boolean; hint?: string }) {
  return (
    <section>
      <div className="mb-2 flex items-baseline gap-2">
        <h2 className={`text-sm font-semibold ${danger && count ? "text-red-700" : ""}`}>{title}</h2>
        <span className={`chip ${danger && count ? "bg-red-100 text-red-700" : "bg-slate-100 text-slate-600"}`}>{count}</span>
        {hint && <span className="text-xs text-slate-400">{hint}</span>}
      </div>
      <div className="card divide-y divide-slate-100">{children}</div>
    </section>
  );
}

function Row({ lead, onOpen, left, children }: { lead: Lead; onOpen: (id: number) => void; left?: ReactNode; children?: ReactNode }) {
  return (
    <button onClick={() => onOpen(lead.id)} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-slate-50">
      {left}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium">
          {lead.name} {lead.company && <span className="font-normal text-slate-500">· {lead.company}</span>}
        </div>
        <div className="mt-0.5">{children}</div>
      </div>
      <span className="text-slate-300">›</span>
    </button>
  );
}
