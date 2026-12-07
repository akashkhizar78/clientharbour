import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { api } from "../api/client";
import { useAIStatus, useLead, useLeadMutation, useMe, useSettings, useUsers } from "../api/hooks";
import type { AISuggestion, AppSettings, LeadDetail, MeetingStatus, PaymentKind, Status, TouchKind, User } from "../api/types";
import { STATUSES } from "../api/types";
import {
  dateShort,
  dateTime,
  fromLocalInput,
  isoDate,
  MEETING_LABELS,
  money,
  num,
  relative,
  SALE_TYPE_LABELS,
  toLocalInput,
} from "../lib/format";
import { useMover } from "./MoveDialog";
import EmailComposer from "./EmailComposer";
import Icon from "./Icon";
import { errorToast, Field, FlagPills, Spinner, toast } from "./ui";

type Tab = "details" | "email" | "meetings" | "money" | "timeline" | "ai";

export default function LeadDrawer({ id, onClose }: { id: number | null; onClose: () => void }) {
  const { data: lead, isLoading } = useLead(id);
  const { data: settings } = useSettings();
  const { data: me } = useMe();
  const [tab, setTab] = useState<Tab>("details");
  const mover = useMover();

  useEffect(() => setTab("details"), [id]);
  useEffect(() => {
    if (id === null) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [id, onClose]);

  if (id === null) return null;
  const privileged = me?.role === "admin" || me?.role === "manager";

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/30" onClick={onClose}>
      <aside
        className="flex h-full w-full max-w-2xl flex-col bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        aria-label="Lead details"
      >
        {isLoading || !lead || !settings || !me ? (
          <Spinner />
        ) : (
          <>
            <header className="border-b border-slate-200 px-4 pb-3 pt-4 sm:px-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate text-lg font-semibold">{lead.name}</h2>
                  <p className="truncate text-sm text-slate-500">
                    {[lead.company, lead.source].filter(Boolean).join(" · ") || "No company or lead source yet"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Status"
                    className="font-medium"
                    value={lead.status}
                    onChange={(e) => mover.requestMove(lead, e.target.value as Status)}
                  >
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {settings.status_labels[s]}
                      </option>
                    ))}
                  </select>
                  <button className="btn-ghost px-2" onClick={onClose} aria-label="Close">
                    ✕
                  </button>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button className="btn-secondary min-h-9 px-3 text-xs" onClick={() => setTab("email")} disabled={!lead.email} title={lead.email ? `Email ${lead.email}` : "No email address"}>
                  <Icon name="mail" className="h-3.5 w-3.5" /> Email
                </button>
                {lead.phone && (
                  <a className="btn-secondary min-h-9 px-3 text-xs" href={`tel:${lead.phone}`}>
                    <Icon name="phone" className="h-3.5 w-3.5" /> Call
                  </a>
                )}
                {lead.linkedin_url && (
                  <a className="btn-secondary min-h-9 px-3 text-xs" href={lead.linkedin_url} target="_blank" rel="noopener noreferrer">
                    <Icon name="link" className="h-3.5 w-3.5" /> LinkedIn
                  </a>
                )}
                <FlagPills flags={lead.flags} />
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center sm:grid-cols-5">
                <Mini label="Amount" value={money(lead.deal_value)} />
                <Mini label="Cash" value={money(lead.cash_collected)} />
                <Mini label="Balance" value={money(lead.balance_due)} danger={lead.flags.deposit_unpaid} />
                <Mini label="Speed to lead" value={lead.speed_to_lead_minutes === null ? "n/a" : `${num(lead.speed_to_lead_minutes)} min`} />
                <Mini label="Last contacted" value={relative(lead.last_touch_at)} danger={lead.flags.aging} />
              </div>
              <nav className="-mb-3 mt-3 flex gap-1 overflow-x-auto scroll-thin">
                {(
                  [
                    ["details", "About"],
                    ["email", "Email"],
                    ["meetings", `Meetings (${lead.meetings.length})`],
                    ["money", `Payments (${lead.payments.length})`],
                    ["timeline", "Activity"],
                    ["ai", "AI assist"],
                  ] as [Tab, string][]
                ).map(([t, label]) => (
                  <button
                    key={t}
                    onClick={() => setTab(t)}
                    className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm ${
                      tab === t ? "border-harbour-700 font-medium text-harbour-800" : "border-transparent text-slate-500"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </nav>
            </header>
            <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5">
              {tab === "details" && <Details lead={lead} settings={settings} me={me} privileged={privileged} onDeleted={onClose} />}
              {tab === "meetings" && <Meetings lead={lead} settings={settings} />}
              {tab === "money" && <Money lead={lead} privileged={privileged} />}
              {tab === "timeline" && <Timeline lead={lead} />}
              {tab === "email" && <EmailComposer lead={lead} settings={settings} me={me} onSent={() => setTab("timeline")} />}
              {tab === "ai" && <AIAssist lead={lead} requestMove={mover.requestMove} />}
            </div>
          </>
        )}
        {mover.dialog}
      </aside>
    </div>
  );
}

function Mini({ label, value, danger }: { label: string; value: ReactNode; danger?: boolean }) {
  return (
    <div className={`rounded-lg px-2 py-1.5 ${danger ? "bg-red-50 text-red-700" : "bg-slate-50"}`}>
      <div className={`text-[11px] ${danger ? "text-red-600" : "text-slate-500"}`}>{label}</div>
      <div className="text-sm font-semibold tabular-nums">{value}</div>
    </div>
  );
}

/* ---------------------------------------------------------------- details */

type Draft = Record<string, string>;

function toDraft(l: LeadDetail): Draft {
  const d: Draft = {
    name: l.name,
    company: l.company ?? "",
    email: l.email ?? "",
    phone: l.phone ?? "",
    linkedin_url: l.linkedin_url ?? "",
    source: l.source ?? "",
    setter_id: l.setter_id ? String(l.setter_id) : "",
    closer_id: l.closer_id ? String(l.closer_id) : "",
    created_at: toLocalInput(l.created_at),
    first_contact_at: toLocalInput(l.first_contact_at),
    offer_made: l.offer_made === null ? "" : l.offer_made ? "yes" : "no",
    sale_type: l.sale_type ?? "",
    loss_reason: l.loss_reason ?? "",
    deal_value: l.deal_value === null ? "" : String(l.deal_value),
    setter_commission_pct: l.setter_commission_pct === null ? "" : String(l.setter_commission_pct),
    closer_commission_pct: l.closer_commission_pct === null ? "" : String(l.closer_commission_pct),
  };
  for (const [k, v] of Object.entries(l.custom_fields ?? {})) d[`cf_${k}`] = v === null ? "" : String(v);
  return d;
}

function Details({
  lead,
  settings,
  me,
  privileged,
  onDeleted,
}: {
  lead: LeadDetail;
  settings: AppSettings;
  me: User;
  privileged: boolean;
  onDeleted: () => void;
}) {
  const { data: users } = useUsers();
  const original = useMemo(() => toDraft(lead), [lead]);
  const [draft, setDraft] = useState<Draft>(original);
  useEffect(() => setDraft(original), [original]);
  const dirty = Object.keys({ ...original, ...draft }).some((k) => (original[k] ?? "") !== (draft[k] ?? ""));

  const save = useLeadMutation((body: Record<string, unknown>) =>
    api<LeadDetail>(`/leads/${lead.id}`, { method: "PATCH", body }),
  );

  function set(k: string, v: string) {
    setDraft((d) => ({ ...d, [k]: v }));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const body: Record<string, unknown> = {};
    const custom: Record<string, string | number | null> = { ...lead.custom_fields };
    let customChanged = false;
    for (const k of Object.keys(draft)) {
      if ((original[k] ?? "") === (draft[k] ?? "")) continue;
      const v = draft[k];
      if (k.startsWith("cf_")) {
        const def = settings.custom_fields.find((c) => `cf_${c.key}` === k);
        custom[k.slice(3)] = v === "" ? null : def?.type === "number" ? Number(v) : v;
        customChanged = true;
      } else if (["setter_id", "closer_id"].includes(k)) body[k] = v ? Number(v) : null;
      else if (["deal_value", "setter_commission_pct", "closer_commission_pct"].includes(k)) body[k] = v === "" ? null : Number(v);
      else if (["created_at", "first_contact_at"].includes(k)) body[k] = fromLocalInput(v);
      else if (k === "offer_made") body[k] = v === "" ? null : v === "yes";
      else body[k] = v === "" ? null : v;
    }
    if (customChanged) body.custom_fields = custom;
    save.mutate(body, { onSuccess: () => toast("Saved"), onError: errorToast });
  }

  async function remove() {
    if (!confirm(`Permanently delete ${lead.name} with all meetings, payments and notes? This cannot be undone.`)) return;
    try {
      await api(`/leads/${lead.id}`, { method: "DELETE" });
      toast("Lead deleted");
      onDeleted();
      window.dispatchEvent(new Event("ch:refresh"));
    } catch (e) {
      errorToast(e);
    }
  }

  async function exportGdpr() {
    try {
      const data = await api(`/leads/${lead.id}/gdpr-export`);
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = Object.assign(document.createElement("a"), { href: url, download: `lead-${lead.id}-export.json` });
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      errorToast(e);
    }
  }

  const active = users?.filter((u) => u.is_active || u.id === lead.setter_id || u.id === lead.closer_id) ?? [];

  return (
    <form onSubmit={submit} className="flex flex-col gap-5 pb-20">
      <Group title="Contact">
        <Field label="Lead name">
          <input required value={draft.name} onChange={(e) => set("name", e.target.value)} />
        </Field>
        <Field label="Company">
          <input value={draft.company} onChange={(e) => set("company", e.target.value)} />
        </Field>
        <Field label="Email">
          <input type="email" value={draft.email} onChange={(e) => set("email", e.target.value)} />
        </Field>
        <Field label="Phone number">
          <input type="tel" value={draft.phone} onChange={(e) => set("phone", e.target.value)} />
        </Field>
        <Field label="LinkedIn URL">
          <input type="url" pattern="https://([a-z]{2,3}\.)?linkedin\.com/.*" placeholder="https://www.linkedin.com/in/..." value={draft.linkedin_url} onChange={(e) => set("linkedin_url", e.target.value)} />
        </Field>
        <Field label="Lead source">
          <select value={draft.source} onChange={(e) => set("source", e.target.value)}>
            <option value="">Not set</option>
            {[...new Set([...settings.sources, ...(lead.source ? [lead.source] : [])])].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <div />
        <Field label="Setter">
          <select value={draft.setter_id} onChange={(e) => set("setter_id", e.target.value)} disabled={me.role === "setter"}>
            <option value="">Unassigned</option>
            {active.filter((u) => u.role === "setter" || u.id === lead.setter_id).map((u) => (
              <option key={u.id} value={u.id}>{u.full_name}</option>
            ))}
          </select>
        </Field>
        <Field label="Closer">
          <select value={draft.closer_id} onChange={(e) => set("closer_id", e.target.value)} disabled={me.role === "closer"}>
            <option value="">Unassigned</option>
            {active.filter((u) => u.role === "closer" || u.id === lead.closer_id).map((u) => (
              <option key={u.id} value={u.id}>{u.full_name}</option>
            ))}
          </select>
        </Field>
      </Group>

      <Group title="Dates">
        <Field label="Create date">
          <input type="datetime-local" value={draft.created_at} onChange={(e) => set("created_at", e.target.value)} />
        </Field>
        <Field label="First contacted" hint="Fills itself in when you log the first call, DM, email or note">
          <input type="datetime-local" value={draft.first_contact_at} onChange={(e) => set("first_contact_at", e.target.value)} />
        </Field>
        <Field label="Date meeting booked">
          <input disabled value={lead.meeting ? dateTime(lead.meeting.booked_at) : "No meeting yet"} />
        </Field>
        <Field label="Date of meeting">
          <input
            disabled
            className={lead.flags.booking_lag ? "border-red-300 bg-red-50 text-red-700" : ""}
            value={lead.meeting ? `${dateTime(lead.meeting.scheduled_for)} · ${MEETING_LABELS[lead.meeting.status]}` : "Add one in Meetings"}
          />
        </Field>
      </Group>

      <Group title="Deal outcome">
        <Field label="Offer made">
          <select value={draft.offer_made} onChange={(e) => set("offer_made", e.target.value)}>
            <option value="">Not yet</option>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
        </Field>
        <Field label="Sale type">
          <select value={draft.sale_type} onChange={(e) => set("sale_type", e.target.value)}>
            <option value="">Not set</option>
            <option value="one_call">{SALE_TYPE_LABELS.one_call}</option>
            <option value="follow_up">{SALE_TYPE_LABELS.follow_up}</option>
          </select>
        </Field>
        {lead.status === "lost" && (
          <Field label="Closed lost reason">
            <select required value={draft.loss_reason} onChange={(e) => set("loss_reason", e.target.value)}>
              {[...new Set([...settings.loss_reasons, ...(lead.loss_reason ? [lead.loss_reason] : [])])].map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </Field>
        )}
      </Group>

      <Group title="Amount and commission">
        <Field label={`Amount (${settings.currency})`}>
          <input type="number" inputMode="decimal" min="0" step="0.01" value={draft.deal_value} onChange={(e) => set("deal_value", e.target.value)} />
        </Field>
        <div />
        <Field label="Setter commission %" hint={privileged ? undefined : "Set by a manager"}>
          <input type="number" min="0" max="100" step="0.01" disabled={!privileged} value={draft.setter_commission_pct} onChange={(e) => set("setter_commission_pct", e.target.value)} />
        </Field>
        <Field label="Closer commission %">
          <input type="number" min="0" max="100" step="0.01" disabled={!privileged} value={draft.closer_commission_pct} onChange={(e) => set("closer_commission_pct", e.target.value)} />
        </Field>
        {lead.setter_earnings !== null && <ReadOnly label="Setter earnings" value={money(lead.setter_earnings)} />}
        {lead.closer_earnings !== null && <ReadOnly label="Closer earnings" value={money(lead.closer_earnings)} />}
      </Group>

      {settings.custom_fields.length > 0 && (
        <Group title="Custom fields">
          {settings.custom_fields.map((cf) => (
            <Field key={cf.key} label={cf.label}>
              {cf.type === "select" ? (
                <select value={draft[`cf_${cf.key}`] ?? ""} onChange={(e) => set(`cf_${cf.key}`, e.target.value)}>
                  <option value="">Not set</option>
                  {cf.options.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              ) : (
                <input
                  type={cf.type === "number" ? "number" : cf.type === "date" ? "date" : "text"}
                  value={draft[`cf_${cf.key}`] ?? ""}
                  onChange={(e) => set(`cf_${cf.key}`, e.target.value)}
                />
              )}
            </Field>
          ))}
        </Group>
      )}

      {privileged && (
        <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4">
          {me.role === "admin" && (
            <button type="button" className="btn-secondary" onClick={exportGdpr}>
              Export data (GDPR)
            </button>
          )}
          <button type="button" className="btn-danger" onClick={remove}>
            Delete lead
          </button>
        </div>
      )}

      {dirty && (
        <div className="sticky bottom-0 -mx-4 flex justify-end gap-2 border-t border-slate-200 bg-surface px-4 py-3 sm:-mx-5 sm:px-5">
          <button type="button" className="btn-secondary" onClick={() => setDraft(original)}>
            Discard
          </button>
          <button className="btn-primary" disabled={save.isPending}>
            Save changes
          </button>
        </div>
      )}
    </form>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{title}</legend>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

function ReadOnly({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1">
      <label>{label}</label>
      <div className="flex min-h-10 items-center rounded-lg bg-slate-50 px-3 text-sm font-medium tabular-nums">{value}</div>
    </div>
  );
}

/* ---------------------------------------------------------------- meetings */

function Meetings({ lead, settings }: { lead: LeadDetail; settings: AppSettings }) {
  const [when, setWhen] = useState("");
  const [booked, setBooked] = useState("");
  const [resched, setResched] = useState<{ id: number; when: string; by: "us" | "them" } | null>(null);

  const add = useLeadMutation((body: Record<string, unknown>) =>
    api<LeadDetail>(`/leads/${lead.id}/meetings`, { method: "POST", body }),
  );
  const update = useLeadMutation((v: { id: number; body: Record<string, unknown> }) =>
    api<LeadDetail>(`/meetings/${v.id}`, { method: "PATCH", body: v.body }),
  );
  const reschedule = useLeadMutation((v: { id: number; body: Record<string, unknown> }) =>
    api<LeadDetail>(`/meetings/${v.id}/reschedule`, { method: "POST", body: v.body }),
  );
  const remove = useLeadMutation((id: number) => api<LeadDetail>(`/meetings/${id}`, { method: "DELETE" }));

  const meetings = [...lead.meetings].reverse();
  return (
    <div className="flex flex-col gap-4">
      <form
        className="card flex flex-col gap-3 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate(
            { scheduled_for: fromLocalInput(when), booked_at: booked ? fromLocalInput(booked) : undefined },
            { onSuccess: () => { setWhen(""); setBooked(""); toast("Meeting booked"); }, onError: errorToast },
          );
        }}
      >
        <div className="text-sm font-medium">Book a meeting</div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Date of meeting *">
            <input type="datetime-local" required value={when} onChange={(e) => setWhen(e.target.value)} />
          </Field>
          <Field label="Booked on" hint="Leave empty for now">
            <input type="datetime-local" value={booked} onChange={(e) => setBooked(e.target.value)} />
          </Field>
        </div>
        <button className="btn-primary self-end" disabled={add.isPending}>Book meeting</button>
      </form>

      {meetings.length === 0 && <p className="text-sm text-slate-500">No meetings yet.</p>}
      {meetings.map((m) => {
        const lagFlag = m.status === "scheduled" && m.booking_lag_days > settings.booking_lag_days;
        return (
          <div key={m.id} className={`card p-3 ${lagFlag ? "border-red-200 bg-red-50/50" : ""}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-medium">{dateTime(m.scheduled_for)}</div>
                <div className={`text-xs ${lagFlag ? "font-medium text-red-700" : "text-slate-500"}`}>
                  Booked {dateTime(m.booked_at)} · lag {num(m.booking_lag_days, 1)} days
                  {lagFlag && ` (over ${settings.booking_lag_days})`}
                </div>
              </div>
              <select
                aria-label="Meeting status"
                value={m.status}
                onChange={(e) => update.mutate({ id: m.id, body: { status: e.target.value as MeetingStatus } }, { onError: errorToast })}
              >
                {Object.entries(MEETING_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </div>
            {m.status === "scheduled" && (
              <div className="mt-2 flex flex-wrap gap-2">
                {(["show", "no_show", "cancelled", "dq"] as MeetingStatus[]).map((s) => (
                  <button key={s} className="btn-secondary min-h-9 px-2.5 text-xs" onClick={() => update.mutate({ id: m.id, body: { status: s } }, { onError: errorToast })}>
                    {MEETING_LABELS[s]}
                  </button>
                ))}
                <button className="btn-secondary min-h-9 px-2.5 text-xs" onClick={() => setResched({ id: m.id, when: "", by: "them" })}>
                  Reschedule
                </button>
                <button className="btn-ghost min-h-9 px-2.5 text-xs" onClick={() => confirm("Delete this meeting?") && remove.mutate(m.id, { onError: errorToast })}>
                  Delete
                </button>
              </div>
            )}
            {resched?.id === m.id && (
              <form
                className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_auto]"
                onSubmit={(e) => {
                  e.preventDefault();
                  reschedule.mutate(
                    { id: m.id, body: { scheduled_for: fromLocalInput(resched.when), by: resched.by } },
                    { onSuccess: () => { setResched(null); toast("Rescheduled. History kept."); }, onError: errorToast },
                  );
                }}
              >
                <input type="datetime-local" required value={resched.when} onChange={(e) => setResched({ ...resched, when: e.target.value })} />
                <select value={resched.by} onChange={(e) => setResched({ ...resched, by: e.target.value as "us" | "them" })}>
                  <option value="them">By them</option>
                  <option value="us">By us</option>
                </select>
                <button className="btn-primary">Save</button>
              </form>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ---------------------------------------------------------------- money */

function Money({ lead, privileged }: { lead: LeadDetail; privileged: boolean }) {
  const [form, setForm] = useState({ kind: "payment" as PaymentKind, amount: "", paid_on: isoDate(new Date()), note: "" });
  const add = useLeadMutation((body: Record<string, unknown>) =>
    api<LeadDetail>(`/leads/${lead.id}/payments`, { method: "POST", body }),
  );
  const remove = useLeadMutation((id: number) => api<LeadDetail>(`/payments/${id}`, { method: "DELETE" }));

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Mini label="Deposits" value={money(lead.deposits)} />
        <Mini label="Cash collected" value={money(lead.cash_collected)} />
        <Mini label="Refunds / clawbacks" value={money(lead.refunds)} />
        <Mini label="Paid in full" value={lead.paid_in_full_on ? dateShort(lead.paid_in_full_on) : "Not yet"} danger={lead.flags.deposit_unpaid} />
        <Mini label="Days to collect" value={lead.days_to_collect ?? "n/a"} />
        <Mini label="Balance due" value={money(lead.balance_due)} />
      </div>

      <form
        className="card grid grid-cols-2 gap-3 p-3 sm:grid-cols-4"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate(
            { kind: form.kind, amount: Number(form.amount), paid_on: form.paid_on, note: form.note || null },
            { onSuccess: () => { setForm({ ...form, amount: "", note: "" }); toast("Payment recorded"); }, onError: errorToast },
          );
        }}
      >
        <Field label="Type">
          <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as PaymentKind })}>
            <option value="deposit">Deposit</option>
            <option value="payment">Payment</option>
            {privileged && <option value="refund">Refund / clawback</option>}
          </select>
        </Field>
        <Field label="Amount">
          <input type="number" inputMode="decimal" min="0.01" step="0.01" required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
        </Field>
        <Field label="Date">
          <input type="date" required value={form.paid_on} onChange={(e) => setForm({ ...form, paid_on: e.target.value })} />
        </Field>
        <Field label="Note">
          <input value={form.note} maxLength={255} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </Field>
        <button className="btn-primary col-span-2 sm:col-span-4 sm:justify-self-end" disabled={add.isPending}>
          Add {form.kind}
        </button>
      </form>

      <div className="card divide-y divide-slate-100">
        {lead.payments.length === 0 && <p className="p-3 text-sm text-slate-500">No payments yet.</p>}
        {lead.payments.map((p) => (
          <div key={p.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
            <div>
              <span className={`chip mr-2 ${p.kind === "refund" ? "bg-red-50 text-red-700" : p.kind === "deposit" ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700"}`}>
                {p.kind}
              </span>
              {dateShort(p.paid_on)}
              {p.note && <span className="ml-2 text-slate-500">{p.note}</span>}
            </div>
            <div className="flex items-center gap-2">
              <span className="font-medium tabular-nums">{p.kind === "refund" ? "-" : ""}{money(p.amount)}</span>
              {privileged && (
                <button className="btn-ghost min-h-8 px-2 text-xs" onClick={() => confirm("Delete this payment?") && remove.mutate(p.id, { onError: errorToast })}>
                  ✕
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- timeline */

const TOUCH: { kind: TouchKind; label: string }[] = [
  { kind: "call", label: "Call" },
  { kind: "dm", label: "DM" },
  { kind: "email", label: "Email" },
  { kind: "linkedin", label: "LinkedIn" },
  { kind: "note", label: "Note" },
];

function Timeline({ lead }: { lead: LeadDetail }) {
  const [kind, setKind] = useState<TouchKind>("call");
  const [body, setBody] = useState("");
  const add = useLeadMutation((b: Record<string, unknown>) =>
    api<LeadDetail>(`/leads/${lead.id}/activities`, { method: "POST", body: b }),
  );
  return (
    <div className="flex flex-col gap-4">
      <form
        className="card flex flex-col gap-2 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate({ kind, body }, { onSuccess: () => { setBody(""); toast("Activity logged. Last contacted updated."); }, onError: errorToast });
        }}
      >
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
          {TOUCH.map((t) => (
            <button type="button" key={t.kind} onClick={() => setKind(t.kind)} className={`btn flex-1 border ${kind === t.kind ? "border-harbour-700 bg-harbour-50 text-harbour-800" : "border-slate-300"}`}>
              {t.label}
            </button>
          ))}
        </div>
        <textarea rows={2} placeholder="What happened? (optional)" value={body} maxLength={5000} onChange={(e) => setBody(e.target.value)} />
        <button className="btn-primary self-end" disabled={add.isPending}>Log activity</button>
      </form>
      <ol className="relative ml-2 border-l border-slate-200">
        {lead.activities.map((a) => (
          <li key={a.id} className="mb-4 ml-4">
            <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-white bg-harbour-500" />
            <div className="text-xs text-slate-500">
              {dateTime(a.created_at)} · {a.user_name ?? "System"} · <span className="uppercase">{a.kind.replace("_", " ")}</span>
            </div>
            {a.body && <div className="whitespace-pre-wrap text-sm">{a.body}</div>}
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ---------------------------------------------------------------- AI */

function AIAssist({ lead, requestMove }: { lead: LeadDetail; requestMove: (l: LeadDetail, s: Status) => void }) {
  const { data: status } = useAIStatus();
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [s, setS] = useState<AISuggestion | null>(null);
  const patch = useLeadMutation((body: Record<string, unknown>) => api<LeadDetail>(`/leads/${lead.id}`, { method: "PATCH", body }));
  const meetingUpdate = useLeadMutation((v: { id: number; status: MeetingStatus }) =>
    api<LeadDetail>(`/meetings/${v.id}`, { method: "PATCH", body: { status: v.status } }),
  );
  const log = useLeadMutation((body: Record<string, unknown>) => api<LeadDetail>(`/leads/${lead.id}/activities`, { method: "POST", body }));

  if (!status) return <Spinner />;
  if (status.provider === "off")
    return (
      <div className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
        <p className="font-medium text-slate-800">AI assist is turned off.</p>
        <p className="mt-1">
          An admin can turn it on in Settings → AI. With Ollama it runs fully on your own server. With the Claude API, only the notes you paste here are sent.
        </p>
      </div>
    );

  async function analyze() {
    setBusy(true);
    try {
      setS(await api<AISuggestion>(`/leads/${lead.id}/ai/parse-notes`, { method: "POST", body: { notes } }));
    } catch (e) {
      errorToast(e);
    } finally {
      setBusy(false);
    }
  }

  async function applyAll() {
    if (!s) return;
    const body: Record<string, unknown> = {};
    if (s.offer_made !== null) body.offer_made = s.offer_made;
    if (s.sale_type) body.sale_type = s.sale_type;
    try {
      if (Object.keys(body).length) await patch.mutateAsync(body);
      if (s.meeting_status && lead.meeting) await meetingUpdate.mutateAsync({ id: lead.meeting.id, status: s.meeting_status });
      await log.mutateAsync({ kind: "note", body: `AI summary: ${s.summary}\nNext step: ${s.next_step}` });
      if (s.outcome && s.outcome !== lead.status) requestMove({ ...lead, loss_reason: s.loss_reason ?? lead.loss_reason }, s.outcome);
      toast("Applied. Check the card before moving on.");
      setS(null);
      setNotes("");
    } catch (e) {
      errorToast(e);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className={`rounded-lg px-3 py-2 text-xs ${status.leaves_server ? "bg-amber-50 text-amber-900" : "bg-emerald-50 text-emerald-800"}`}>
        {status.leaves_server
          ? `Using Claude API (${status.model}). The notes you paste are sent to Anthropic. Leave out anything sensitive.`
          : `Using Ollama (${status.model}) on your own server. Nothing leaves your server.`}
      </div>
      <Field label="Paste call notes">
        <textarea rows={6} value={notes} maxLength={6000} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Showed up on time. Liked the program but said it's too expensive right now, wants to talk to his wife. Follow up Friday." />
      </Field>
      <button className="btn-primary self-end" disabled={busy || notes.trim().length < 10} onClick={analyze}>
        {busy ? "Reading notes…" : "Suggest fields"}
      </button>
      {s && (
        <div className="card p-3 text-sm">
          <p className="mb-2">{s.summary}</p>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
            <dt className="text-slate-500">Meeting status</dt>
            <dd>{s.meeting_status ? MEETING_LABELS[s.meeting_status] : "n/a"}</dd>
            <dt className="text-slate-500">Offer made</dt>
            <dd>{s.offer_made === null ? "n/a" : s.offer_made ? "Yes" : "No"}</dd>
            <dt className="text-slate-500">Sale type</dt>
            <dd>{s.sale_type ? SALE_TYPE_LABELS[s.sale_type] : "n/a"}</dd>
            <dt className="text-slate-500">Outcome</dt>
            <dd>{s.outcome ?? "n/a"}</dd>
            <dt className="text-slate-500">Closed lost reason</dt>
            <dd>{s.loss_reason ?? "n/a"}</dd>
          </dl>
          <p className="mt-2 rounded bg-harbour-50 px-2 py-1.5 text-harbour-900">
            <span className="font-medium">Next step:</span> {s.next_step}
          </p>
          <div className="mt-3 flex justify-end gap-2">
            <button className="btn-secondary" onClick={() => setS(null)}>Discard</button>
            <button className="btn-primary" onClick={applyAll}>Apply to card</button>
          </div>
        </div>
      )}
    </div>
  );
}
