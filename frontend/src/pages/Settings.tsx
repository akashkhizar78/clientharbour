import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { api } from "../api/client";
import { useAIStatus, useMe, useSettings } from "../api/hooks";
import type { AppSettings, AuditRow, CustomFieldDef, EmailTemplate, Goal, Role, User } from "../api/types";
import { STATUSES } from "../api/types";
import Icon from "../components/Icon";
import { errorToast, Field, Modal, PageHeader, Spinner, toast } from "../components/ui";
import { normalizeTheme, THEMES, type ThemeKey } from "../lib/theme";
import { dateTime, money, ROLE_LABELS } from "../lib/format";

type Tab = "general" | "lists" | "thresholds" | "team" | "goals" | "fields" | "templates" | "ai" | "audit";
const TABS: [Tab, string, string][] = [
  ["general", "General", "gear"],
  ["team", "Team", "users"],
  ["goals", "Quotas", "target"],
  ["lists", "Lists & labels", "list"],
  ["thresholds", "At-risk rules & forecast", "alert"],
  ["fields", "Custom fields", "pencil"],
  ["templates", "Email templates", "mail"],
  ["ai", "AI", "sparkle"],
  ["audit", "Audit log", "shield"],
];

export default function SettingsPage() {
  const { data: me } = useMe();
  const { data: settings } = useSettings();
  const isAdmin = me?.role === "admin";
  const [tab, setTab] = useState<Tab>(isAdmin ? "general" : "goals");
  if (!settings || !me) return <Spinner />;
  if (me.role !== "admin" && me.role !== "manager") return <Navigate to="/" replace />;
  const tabs = isAdmin ? TABS : TABS.filter(([t]) => t === "goals");

  return (
    <>
      <PageHeader title="Settings" subtitle={isAdmin ? "Shape ClientHarbour to how your team sells" : "Managers set monthly quotas"} />
      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        <nav className="scroll-thin -mx-3 flex gap-1 overflow-x-auto px-3 lg:sticky lg:top-6 lg:mx-0 lg:h-fit lg:flex-col lg:overflow-visible lg:px-0">
          {tabs.map(([t, label, icon]) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`flex min-h-10 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-lg px-3 text-sm transition ${
                tab === t ? "bg-surface font-medium text-harbour-800 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-surface/70"
              }`}
            >
              <Icon name={icon} className={`h-4 w-4 ${tab === t ? "text-harbour-700" : "text-slate-400"}`} />
              {label}
            </button>
          ))}
        </nav>
        <div className="min-w-0 max-w-4xl">
          {tab === "general" && <General s={settings} />}
          {tab === "lists" && <Lists s={settings} />}
          {tab === "thresholds" && <Thresholds s={settings} />}
          {tab === "team" && <Team me={me} />}
          {tab === "goals" && <Goals />}
          {tab === "fields" && <CustomFields s={settings} />}
          {tab === "templates" && <EmailTemplates s={settings} />}
          {tab === "ai" && <AISettings s={settings} />}
          {tab === "audit" && <Audit />}
        </div>
      </div>
    </>
  );
}

function useSaveSettings() {
  const qc = useQueryClient();
  return async (patch: Partial<AppSettings>) => {
    try {
      const s = await api<AppSettings>("/settings", { method: "PATCH", body: patch });
      qc.setQueryData(["settings"], s);
      qc.invalidateQueries({ queryKey: ["ai-status"] });
      qc.invalidateQueries({ queryKey: ["leads"] });
      toast("Settings saved");
    } catch (e) {
      errorToast(e);
    }
  };
}

function FormCard({ onSubmit, children, title, hint }: { onSubmit: () => void; children: ReactNode; title?: string; hint?: string }) {
  return (
    <form
      className="card flex flex-col gap-4 p-5"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {title && (
        <div>
          <h2 className="font-semibold">{title}</h2>
          {hint && <p className="text-sm text-slate-500">{hint}</p>}
        </div>
      )}
      {children}
      <button className="btn-primary self-end">Save</button>
    </form>
  );
}

function General({ s }: { s: AppSettings }) {
  const save = useSaveSettings();
  const [v, setV] = useState({
    theme: normalizeTheme(s.theme),
    company_name: s.company_name,
    currency: s.currency,
    commission_base: s.commission_base,
    default_setter_commission_pct: s.default_setter_commission_pct,
    default_closer_commission_pct: s.default_closer_commission_pct,
  });
  return (
    <FormCard title="General" hint="Company details, money and the default look for everyone" onSubmit={() => save({ ...v, currency: v.currency.toUpperCase() })}>
      <div>
        <div className="mb-2 text-xs font-medium text-slate-600">Default colour theme (each person can still pick their own under Your account)</div>
        <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
          {THEMES.map((t) => (
            <button
              type="button"
              key={t.key}
              onClick={() => setV({ ...v, theme: t.key as ThemeKey })}
              className={`rounded-xl border p-2.5 text-left transition ${v.theme === t.key ? "border-harbour-600 ring-2 ring-harbour-100" : "border-slate-200 hover:border-slate-300"}`}
            >
              <div className="flex h-8 overflow-hidden rounded-md">
                {t.swatches.map((c) => (
                  <span key={c} className="flex-1" style={{ background: c }} />
                ))}
              </div>
              <div className="mt-1.5 text-sm font-medium">{t.label}</div>
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Company name">
          <input value={v.company_name} maxLength={80} onChange={(e) => setV({ ...v, company_name: e.target.value })} />
        </Field>
        <Field label="Currency (ISO code)" hint="EUR, USD, GBP, PKR…">
          <input value={v.currency} maxLength={3} pattern="[A-Za-z]{3}" onChange={(e) => setV({ ...v, currency: e.target.value })} />
        </Field>
        <Field label="Commission is paid on" hint="Cash collected is safer: nobody earns on money that never came in">
          <select value={v.commission_base} onChange={(e) => setV({ ...v, commission_base: e.target.value as AppSettings["commission_base"] })}>
            <option value="cash">Cash collected</option>
            <option value="deal_value">Amount (when closed won)</option>
          </select>
        </Field>
        <div />
        <Field label="Default setter %" hint="Used for new reps; each rep's own % is set in Team">
          <input type="number" min="0" max="100" step="0.1" value={v.default_setter_commission_pct} onChange={(e) => setV({ ...v, default_setter_commission_pct: Number(e.target.value) })} />
        </Field>
        <Field label="Default closer %">
          <input type="number" min="0" max="100" step="0.1" value={v.default_closer_commission_pct} onChange={(e) => setV({ ...v, default_closer_commission_pct: Number(e.target.value) })} />
        </Field>
      </div>
    </FormCard>
  );
}

function Lists({ s }: { s: AppSettings }) {
  const save = useSaveSettings();
  const [sources, setSources] = useState(s.sources.join("\n"));
  const [reasons, setReasons] = useState(s.loss_reasons.join("\n"));
  const [labels, setLabels] = useState(s.status_labels);
  const lines = (t: string) => [...new Set(t.split("\n").map((x) => x.trim()).filter(Boolean))];
  return (
    <FormCard title="Lists & labels" hint="Lead sources, closed lost reasons and deal stage names" onSubmit={() => save({ sources: lines(sources), loss_reasons: lines(reasons), status_labels: labels })}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Lead sources (one per line)">
          <textarea rows={8} value={sources} onChange={(e) => setSources(e.target.value)} />
        </Field>
        <Field label="Closed lost reasons (one per line)">
          <textarea rows={8} value={reasons} onChange={(e) => setReasons(e.target.value)} />
        </Field>
      </div>
      <div>
        <div className="mb-2 text-xs font-medium text-slate-600">Deal stage names</div>
        <div className="grid gap-2 sm:grid-cols-2">
          {STATUSES.map((st) => (
            <input key={st} aria-label={st} value={labels[st]} maxLength={40} onChange={(e) => setLabels({ ...labels, [st]: e.target.value })} />
          ))}
        </div>
      </div>
    </FormCard>
  );
}

function Thresholds({ s }: { s: AppSettings }) {
  const save = useSaveSettings();
  const keys = [
    ["booking_lag_days", "At risk: booking lag over (days)", 1],
    ["aging_days", "At risk: follow-up not contacted for (days)", 1],
    ["deposit_unpaid_days", "At risk: deposit unpaid for (days)", 1],
    ["projection_min_calls", "Calls needed before the forecast uses real rates", 1],
    ["projection_history_days", "Forecast history window (days)", 1],
    ["projection_spread_pct", "Best case / Commit spread (%)", 1],
    ["default_show_rate", "Default show-up rate (0-1)", 0.01],
    ["default_offer_rate", "Default offer rate (0-1)", 0.01],
    ["default_close_on_offer_rate", "Default win rate on offers (0-1)", 0.01],
    ["default_follow_up_close_rate", "Default follow-up win rate (0-1)", 0.01],
    ["default_avg_deal_size", "Default average deal size", 1],
    ["default_upfront_cash_ratio", "Default cash collected within 30 days (0-1)", 0.01],
    ["default_balance_collection_rate", "Default open balance collected per month (0-1)", 0.01],
  ] as const;
  const [v, setV] = useState<Record<string, number>>(Object.fromEntries(keys.map(([k]) => [k, s[k]])));
  return (
    <FormCard title="At-risk rules & forecast" hint="When deals are flagged at risk, and the rates the forecast uses until it has enough history" onSubmit={() => save(v as Partial<AppSettings>)}>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {keys.map(([k, label, step]) => (
          <Field key={k} label={label}>
            <input type="number" step={step} min="0" value={v[k]} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })} />
          </Field>
        ))}
      </div>
    </FormCard>
  );
}

function Team({ me }: { me: User }) {
  const qc = useQueryClient();
  const { data: users, isLoading } = useQuery({ queryKey: ["users-full"], queryFn: () => api<User[]>("/users/full") });
  const [editing, setEditing] = useState<Partial<User> & { password?: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const body: Record<string, unknown> = {
      full_name: editing.full_name,
      role: editing.role,
      default_commission_pct: Number(editing.default_commission_pct ?? 0),
    };
    if (editing.password) body.password = editing.password;
    try {
      if (editing.id) await api(`/users/${editing.id}`, { method: "PATCH", body: { ...body, is_active: editing.is_active } });
      else await api("/users", { method: "POST", body: { ...body, email: editing.email } });
      toast(editing.id ? "User updated" : "User added");
      setEditing(null);
      qc.invalidateQueries({ queryKey: ["users-full"] });
      qc.invalidateQueries({ queryKey: ["users"] });
    } catch (err) {
      errorToast(err);
    }
  }

  if (isLoading) return <Spinner />;
  return (
    <>
      <div className="mb-3 flex justify-end">
        <button className="btn-primary" onClick={() => setEditing({ role: "setter", is_active: true, default_commission_pct: 0 })}>
          + Add team member
        </button>
      </div>
      <div className="card divide-y divide-slate-100">
        {users?.map((u) => (
          <div key={u.id} className={`flex items-center justify-between gap-3 px-3 py-2.5 ${u.is_active ? "" : "opacity-50"}`}>
            <div className="min-w-0">
              <div className="truncate text-sm font-medium">
                {u.full_name} {!u.is_active && <span className="chip bg-slate-100 text-slate-600">inactive</span>}
              </div>
              <div className="truncate text-xs text-slate-500">
                {u.email} · {ROLE_LABELS[u.role]}
                {(u.role === "setter" || u.role === "closer") && ` · ${u.default_commission_pct}% commission`}
              </div>
            </div>
            <button className="btn-secondary" onClick={() => setEditing({ ...u })}>
              Edit
            </button>
          </div>
        ))}
      </div>
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? "Edit team member" : "Add team member"}>
        {editing && (
          <form onSubmit={submit} className="flex flex-col gap-3">
            <Field label="Full name">
              <input required value={editing.full_name ?? ""} onChange={(e) => setEditing({ ...editing, full_name: e.target.value })} />
            </Field>
            {!editing.id && (
              <Field label="Email">
                <input type="email" required value={editing.email ?? ""} onChange={(e) => setEditing({ ...editing, email: e.target.value })} />
              </Field>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Role">
                <select value={editing.role} disabled={editing.id === me.id} onChange={(e) => setEditing({ ...editing, role: e.target.value as Role })}>
                  {(["setter", "closer", "manager", "admin"] as Role[]).map((r) => (
                    <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                  ))}
                </select>
              </Field>
              <Field label="Commission %">
                <input type="number" min="0" max="100" step="0.1" value={editing.default_commission_pct ?? 0} onChange={(e) => setEditing({ ...editing, default_commission_pct: Number(e.target.value) })} />
              </Field>
            </div>
            <Field label={editing.id ? "New password (optional)" : "Temporary password"} hint="At least 10 characters. Share it privately and ask them to change it.">
              <input type="password" autoComplete="new-password" minLength={10} required={!editing.id} value={editing.password ?? ""} onChange={(e) => setEditing({ ...editing, password: e.target.value })} />
            </Field>
            {editing.id && editing.id !== me.id && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={editing.is_active} onChange={(e) => setEditing({ ...editing, is_active: e.target.checked })} />
                Active (unticking signs them out and blocks access; their leads and history stay)
              </label>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setEditing(null)}>Cancel</button>
              <button className="btn-primary">Save</button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}

function Goals() {
  const qc = useQueryClient();
  const { data: goals } = useQuery({ queryKey: ["goals"], queryFn: () => api<Goal[]>("/goals") });
  const { data: users } = useQuery({ queryKey: ["users"], queryFn: () => api<{ id: number; full_name: string; role: Role; is_active: boolean }[]>("/users") });
  const now = new Date();
  const [month, setMonth] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const reps = (users ?? []).filter((u) => u.is_active && (u.role === "setter" || u.role === "closer"));
  const rows: { key: string; userId: number | null; label: string; sub: string }[] = [
    { key: "team", userId: null, label: "Team quota", sub: "Whole team, all reps" },
    ...reps.map((u) => ({ key: String(u.id), userId: u.id, label: u.full_name, sub: u.role === "setter" ? "Setter" : "Closer" })),
  ];

  useEffect(() => {
    const next: Record<string, string> = {};
    for (const r of rows) {
      const g = goals?.find((x) => x.month === month && x.user_id === r.userId);
      next[r.key] = g ? String(g.amount) : "";
    }
    setDraft(next);
  }, [month, goals, users]); // eslint-disable-line react-hooks/exhaustive-deps

  async function saveAll() {
    try {
      for (const r of rows) {
        const existing = goals?.find((x) => x.month === month && x.user_id === r.userId);
        const v = draft[r.key];
        if (v === "" && existing) await api(`/goals?month=${month}${r.userId ? `&user_id=${r.userId}` : ""}`, { method: "DELETE" });
        else if (v !== "" && Number(v) !== existing?.amount) await api("/goals", { method: "PUT", body: { month, amount: Number(v), user_id: r.userId } });
      }
      toast("Quotas saved");
      for (const k of ["goals", "dashboard", "forecast", "home"]) qc.invalidateQueries({ queryKey: [k] });
    } catch (e) {
      errorToast(e);
    }
  }

  const repTotal = reps.reduce((sum, u) => sum + (Number(draft[String(u.id)]) || 0), 0);
  return (
    <FormCard title="Monthly quotas" hint="Quota attainment on Home, Dashboard and Forecast. Leave a field empty for no quota." onSubmit={saveAll}>
      <Field label="Month">
        <input type="month" required value={month} onChange={(e) => setMonth(e.target.value)} className="max-w-xs" />
      </Field>
      <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
        {rows.map((r) => (
          <div key={r.key} className={`flex items-center justify-between gap-3 px-4 py-2.5 ${r.userId === null ? "bg-harbour-50/60" : ""}`}>
            <div className="min-w-0">
              <div className="truncate text-sm font-medium">{r.label}</div>
              <div className="text-xs text-slate-500">{r.sub}</div>
            </div>
            <input
              type="number"
              min="0"
              step="100"
              aria-label={`${r.label} quota`}
              className="w-40 text-right"
              placeholder="No quota"
              value={draft[r.key] ?? ""}
              onChange={(e) => setDraft({ ...draft, [r.key]: e.target.value })}
            />
          </div>
        ))}
      </div>
      {repTotal > 0 && (
        <p className="text-xs text-slate-500">
          Rep quotas add up to {money(repTotal)}. Setters and closers share deals, so rep quotas usually add up to more than the team quota.
        </p>
      )}
    </FormCard>
  );
}

function CustomFields({ s }: { s: AppSettings }) {
  const save = useSaveSettings();
  const [fields, setFields] = useState<CustomFieldDef[]>(s.custom_fields);
  const update = (i: number, patch: Partial<CustomFieldDef>) => setFields(fields.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  return (
    <FormCard title="Custom fields" onSubmit={() => save({ custom_fields: fields })}>
      <p className="text-sm text-slate-600">Add your own fields to every lead card, like Budget, Industry or Package. They show up in the lead drawer.</p>
      {fields.map((f, i) => (
        <div key={i} className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-2 sm:grid-cols-[1fr_1fr_auto_auto]">
          <input
            placeholder="Label"
            value={f.label}
            required
            onChange={(e) => update(i, { label: e.target.value, key: f.key || "" })}
            onBlur={() => !f.key && update(i, { key: f.label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").replace(/^(\d)/, "f_$1").slice(0, 40) || `field_${i + 1}` })}
          />
          <select value={f.type} onChange={(e) => update(i, { type: e.target.value as CustomFieldDef["type"] })}>
            <option value="text">Text</option>
            <option value="number">Number</option>
            <option value="date">Date</option>
            <option value="select">Dropdown</option>
          </select>
          {f.type === "select" ? (
            <input className="col-span-2 sm:col-span-1" placeholder="Options, comma separated" value={f.options.join(", ")} onChange={(e) => update(i, { options: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} />
          ) : (
            <span className="hidden sm:block" />
          )}
          <button type="button" className="btn-ghost" onClick={() => setFields(fields.filter((_, j) => j !== i))}>
            Remove
          </button>
        </div>
      ))}
      <button type="button" className="btn-secondary self-start" onClick={() => setFields([...fields, { key: "", label: "", type: "text", options: [] }])}>
        + Add field
      </button>
    </FormCard>
  );
}

function EmailTemplates({ s }: { s: AppSettings }) {
  const save = useSaveSettings();
  const [list, setList] = useState<EmailTemplate[]>(s.email_templates ?? []);
  const edit = (i: number, k: keyof EmailTemplate, v: string) => setList((l) => l.map((t, j) => (j === i ? { ...t, [k]: v } : t)));
  return (
    <FormCard
      title="Email templates"
      hint="Ready-made emails reps can pick in a lead's Email tab. Placeholders are filled in for each lead: {{first_name}}, {{name}}, {{company}}, {{amount}}, {{sender_name}}."
      onSubmit={() => save({ email_templates: list.filter((t) => t.name.trim() && t.subject.trim() && t.body.trim()) })}
    >
      {list.map((t, i) => (
        <div key={i} className="grid gap-3 rounded-lg border border-slate-200 p-4 lg:grid-cols-2">
          <Field label="Template name">
            <input maxLength={80} value={t.name} onChange={(e) => edit(i, "name", e.target.value)} />
          </Field>
          <Field label="Subject">
            <input maxLength={200} value={t.subject} onChange={(e) => edit(i, "subject", e.target.value)} />
          </Field>
          <div className="lg:col-span-2">
            <Field label="Message">
              <textarea rows={6} maxLength={5000} value={t.body} onChange={(e) => edit(i, "body", e.target.value)} />
            </Field>
          </div>
          <button type="button" className="btn-danger justify-self-start" onClick={() => setList((l) => l.filter((_, j) => j !== i))}>
            Remove
          </button>
        </div>
      ))}
      <button type="button" className="btn-secondary self-start" disabled={list.length >= 30} onClick={() => setList((l) => [...l, { name: "", subject: "", body: "" }])}>
        <Icon name="plus" /> Add template
      </button>
    </FormCard>
  );
}

function AISettings({ s }: { s: AppSettings }) {
  const save = useSaveSettings();
  const { data: status } = useAIStatus();
  const [provider, setProvider] = useState(s.ai_provider ?? "off");
  return (
    <FormCard title="AI assist" hint="Off by default. Choose where the model runs." onSubmit={() => save({ ai_provider: provider })}>
      <Field label="AI provider">
        <select value={provider} onChange={(e) => setProvider(e.target.value as "off" | "ollama" | "anthropic")}>
          <option value="off">Off (default)</option>
          <option value="ollama">Ollama: local model, nothing leaves your server</option>
          <option value="anthropic">Claude API: needs ANTHROPIC_API_KEY on the server</option>
        </select>
      </Field>
      <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
        <li><b>Call notes to fields:</b> reps paste notes, AI suggests meeting status, offer, outcome and next step. Nothing is saved until the rep applies it.</li>
        <li><b>Weekly insight:</b> AI explains this week vs last week. Only aggregated numbers are sent, never names, emails or phones.</li>
      </ul>
      {status && (
        <p className={`rounded-lg px-3 py-2 text-sm ${status.provider === "off" ? "bg-slate-50 text-slate-600" : "bg-emerald-50 text-emerald-800"}`}>
          Active now: <b>{status.provider}</b>
          {status.model && ` (${status.model})`}
          {provider === "anthropic" && !status.anthropic_key_configured && " · No API key found, so AI stays off until ANTHROPIC_API_KEY is set."}
        </p>
      )}
    </FormCard>
  );
}

function Audit() {
  const { data, isLoading } = useQuery({ queryKey: ["audit"], queryFn: () => api<AuditRow[]>("/users/audit") });
  if (isLoading) return <Spinner />;
  return (
    <div className="card scroll-thin overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-500">
            <th className="px-3 py-2">When</th>
            <th className="px-3 py-2">Who</th>
            <th className="px-3 py-2">Action</th>
            <th className="px-3 py-2">Details</th>
            <th className="px-3 py-2">IP</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {data?.map((r) => (
            <tr key={r.id}>
              <td className="whitespace-nowrap px-3 py-1.5">{dateTime(r.created_at)}</td>
              <td className="whitespace-nowrap px-3 py-1.5">{r.user ?? "n/a"}</td>
              <td className="whitespace-nowrap px-3 py-1.5 font-medium">{r.action.replace(/_/g, " ")}</td>
              <td className="px-3 py-1.5 text-xs text-slate-500">
                {r.entity && `${r.entity} #${r.entity_id} `}
                {Object.keys(r.detail).length > 0 && JSON.stringify(r.detail)}
              </td>
              <td className="whitespace-nowrap px-3 py-1.5 text-xs text-slate-500">{r.ip}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
