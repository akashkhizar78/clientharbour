import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  pointerWithin,
  PointerSensor,
  rectIntersection,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from "@dnd-kit/core";
import { useMemo, useState } from "react";
import { useLeads, useSettings } from "../api/hooks";
import type { Lead, Status } from "../api/types";
import { STATUSES } from "../api/types";
import { useOpenLead } from "../components/drawer";
import Filters, { useLeadFilterState } from "../components/Filters";
import { useMover } from "../components/MoveDialog";
import Icon from "../components/Icon";
import QuickAdd from "../components/QuickAdd";
import { Avatar, hasFlag, PageHeader, Spinner } from "../components/ui";
import { dateShort, money, relative, timeOnly } from "../lib/format";

// Drop where the pointer is; fall back to overlap for keyboard dragging.
const collision: CollisionDetection = (args) => {
  const hits = pointerWithin(args);
  return hits.length ? hits : rectIntersection(args);
};

export default function Board() {
  const { data: settings } = useSettings();
  const [filters, setFilters] = useLeadFilterState();
  const { data: leads, isLoading } = useLeads({ ...filters, board: true });
  const { requestMove, dialog } = useMover();
  const openLead = useOpenLead();
  const [adding, setAdding] = useState(false);
  const [dragging, setDragging] = useState<Lead | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor),
  );

  const columns = useMemo(() => {
    const map = Object.fromEntries(STATUSES.map((s) => [s, [] as Lead[]])) as Record<Status, Lead[]>;
    for (const l of leads ?? []) map[l.status].push(l);
    return map;
  }, [leads]);

  function onDragEnd(e: DragEndEvent) {
    setDragging(null);
    const lead = leads?.find((l) => l.id === e.active.id);
    const target = e.over?.id as Status | undefined;
    if (!lead || !target || target === lead.status) return;
    requestMove(lead, target, 0);
  }

  if (!settings) return <Spinner />;
  return (
    <>
      <PageHeader
        title="Pipeline"
        subtitle="Drag a deal to change its stage. Deals closed more than 30 days ago live in Leads."
        actions={
          <button className="btn-primary" onClick={() => setAdding(true)}>
            + Create lead
          </button>
        }
      />
      <Filters value={filters} onChange={setFilters} className="mb-4" />
      {isLoading ? (
        <Spinner />
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={collision}
          onDragStart={(e) => setDragging(leads?.find((l) => l.id === e.active.id) ?? null)}
          onDragCancel={() => setDragging(null)}
          onDragEnd={onDragEnd}
        >
          <div className="scroll-thin -mx-3 flex h-[calc(100dvh-15rem)] min-h-[420px] snap-x gap-3 overflow-x-auto px-3 pb-2 sm:-mx-5 sm:px-5 md:h-[calc(100dvh-12rem)]">
            {STATUSES.map((s) => (
              <Column key={s} status={s} label={settings.status_labels[s]} leads={columns[s]} onOpen={openLead} />
            ))}
          </div>
          <DragOverlay>{dragging && <Card lead={dragging} overlay />}</DragOverlay>
        </DndContext>
      )}
      <QuickAdd open={adding} onClose={() => setAdding(false)} onCreated={openLead} />
      {dialog}
    </>
  );
}

const COLUMN_ACCENT: Record<Status, string> = {
  new: "bg-slate-400",
  proposal: "bg-indigo-400",
  deposit: "bg-amber-400",
  follow_up: "bg-sky-500",
  meeting_follow_up: "bg-cyan-500",
  won: "bg-emerald-500",
  lost: "bg-slate-300",
};

function Column({ status, label, leads, onOpen }: { status: Status; label: string; leads: Lead[]; onOpen: (id: number) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const total = leads.reduce((sum, l) => sum + (l.deal_value ?? 0), 0);
  const flagged = leads.filter((l) => hasFlag(l.flags)).length;
  return (
    <div
      ref={setNodeRef}
      className={`flex w-[78vw] max-w-72 shrink-0 snap-start flex-col rounded-xl bg-slate-500/[0.07] ring-1 ring-slate-900/5 sm:w-72 ${
        isOver ? "ring-2 ring-harbour-500" : ""
      }`}
    >
      <div className="flex items-center justify-between px-3 pb-2 pt-3">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${COLUMN_ACCENT[status]}`} />
          <span className="text-sm font-semibold">{label}</span>
          <span className="text-xs text-slate-500">{leads.length}</span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          {flagged > 0 && <span className="chip bg-red-100 text-red-700">⚠ {flagged}</span>}
          {total > 0 && <span className="text-slate-500 tabular-nums">{money(total, { compact: true })}</span>}
        </div>
      </div>
      <div className="scroll-thin flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
        {leads.map((l) => (
          <Draggable key={l.id} lead={l} onOpen={onOpen} />
        ))}
      </div>
    </div>
  );
}

function Draggable({ lead, onOpen }: { lead: Lead; onOpen: (id: number) => void }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: lead.id });
  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      onClick={() => onOpen(lead.id)}
      className={`touch-manipulation ${isDragging ? "opacity-30" : ""}`}
    >
      <Card lead={lead} />
    </div>
  );
}

function Card({ lead, overlay }: { lead: Lead; overlay?: boolean }) {
  const flagged = hasFlag(lead.flags);
  const m = lead.meeting;
  return (
    <article
      className={`cursor-grab rounded-lg border bg-surface p-2.5 text-left shadow-sm transition hover:shadow ${
        flagged ? "border-red-300 ring-1 ring-red-200" : "border-slate-200"
      } ${overlay ? "rotate-2 shadow-lg" : ""}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-medium">{lead.name}</div>
          <div className="truncate text-xs text-slate-500">{[lead.company, lead.source].filter(Boolean).join(" · ") || " "}</div>
        </div>
        {lead.deal_value !== null && <div className="shrink-0 text-xs font-semibold tabular-nums">{money(lead.deal_value, { compact: true })}</div>}
      </div>
      {m && (
        <div className={`mt-1.5 text-xs ${lead.flags.booking_lag ? "font-medium text-red-700" : "text-slate-600"}`}>
          <Icon name="calendar" className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />
          {dateShort(m.scheduled_for)} {timeOnly(m.scheduled_for)}
          {m.status !== "scheduled" && <span className="text-slate-400"> · {m.status.replace("_", " ")}</span>}
        </div>
      )}
      {flagged && (
        <div className="mt-1.5 space-y-0.5">
          {lead.flags.reasons.map((r) => (
            <div key={r} className="text-[11px] font-medium text-red-700">⚠ {r}</div>
          ))}
        </div>
      )}
      <div className="mt-2 flex items-center justify-between">
        <div className="flex -space-x-1">
          <Avatar name={lead.setter_name} />
          <Avatar name={lead.closer_name} tone="harbour" />
        </div>
        <span className={`text-[11px] ${lead.flags.aging ? "font-medium text-red-700" : "text-slate-400"}`}>
          {lead.last_touch_at ? `contacted ${relative(lead.last_touch_at)}` : "not contacted yet"}
        </span>
      </div>
    </article>
  );
}
