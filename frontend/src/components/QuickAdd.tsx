import { useState, type FormEvent } from "react";
import { api } from "../api/client";
import { useLeadMutation, useMe, useSettings, useUsers } from "../api/hooks";
import type { LeadDetail } from "../api/types";
import { errorToast, Field, Modal, toast } from "./ui";

/** Fast lead capture: name, phone, source. Everything else can be filled in later. */
export default function QuickAdd({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated?: (id: number) => void }) {
  const { data: me } = useMe();
  const { data: settings } = useSettings();
  const { data: users } = useUsers();
  const [form, setForm] = useState({ name: "", phone: "", email: "", company: "", source: "", setter_id: "", closer_id: "" });
  const [more, setMore] = useState(false);
  const privileged = me?.role === "admin" || me?.role === "manager";

  const create = useLeadMutation((body: Record<string, unknown>) => api<LeadDetail>("/leads", { method: "POST", body }));

  function set<K extends keyof typeof form>(k: K, v: string) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const body: Record<string, unknown> = { name: form.name.trim() };
    for (const k of ["phone", "email", "company", "source"] as const) if (form[k].trim()) body[k] = form[k].trim();
    if (form.setter_id) body.setter_id = Number(form.setter_id);
    if (form.closer_id) body.closer_id = Number(form.closer_id);
    create.mutate(body, {
      onSuccess: (lead) => {
        toast(`${lead.name} added`);
        setForm({ name: "", phone: "", email: "", company: "", source: "", setter_id: "", closer_id: "" });
        onClose();
        onCreated?.(lead.id);
      },
      onError: errorToast,
    });
  }

  const active = users?.filter((u) => u.is_active) ?? [];
  return (
    <Modal open={open} onClose={onClose} title="Create lead">
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Name *">
          <input required autoFocus value={form.name} onChange={(e) => set("name", e.target.value)} maxLength={160} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Phone">
            <input type="tel" inputMode="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} maxLength={50} />
          </Field>
          <Field label="Lead source">
            <select value={form.source} onChange={(e) => set("source", e.target.value)}>
              <option value="">Choose</option>
              {settings?.sources.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </Field>
        </div>
        {!more ? (
          <button type="button" className="self-start text-sm text-harbour-700 hover:underline" onClick={() => setMore(true)}>
            + Email, company, assignment
          </button>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Email">
                <input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
              </Field>
              <Field label="Company">
                <input value={form.company} onChange={(e) => set("company", e.target.value)} maxLength={160} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {(privileged || me?.role === "closer") && (
                <Field label="Setter">
                  <select value={form.setter_id} onChange={(e) => set("setter_id", e.target.value)}>
                    <option value="">Unassigned</option>
                    {active.filter((u) => u.role === "setter").map((u) => (
                      <option key={u.id} value={u.id}>{u.full_name}</option>
                    ))}
                  </select>
                </Field>
              )}
              {(privileged || me?.role === "setter") && (
                <Field label="Closer">
                  <select value={form.closer_id} onChange={(e) => set("closer_id", e.target.value)}>
                    <option value="">Unassigned</option>
                    {active.filter((u) => u.role === "closer").map((u) => (
                      <option key={u.id} value={u.id}>{u.full_name}</option>
                    ))}
                  </select>
                </Field>
              )}
            </div>
          </>
        )}
        <p className="text-xs text-slate-500">Create date is stamped automatically, so Speed to Lead starts now.</p>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" disabled={create.isPending}>
            Create lead
          </button>
        </div>
      </form>
    </Modal>
  );
}
