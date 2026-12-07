import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api/client";
import { useConnectors, useLeadMutation } from "../api/hooks";
import type { AppSettings, EmailTemplate, LeadDetail, User } from "../api/types";
import { money } from "../lib/format";
import Icon from "./Icon";
import { errorToast, Field, Spinner, toast } from "./ui";

/** Fill {{placeholders}} from the lead and the sender, like CRM email templates. */
export function renderTemplate(text: string, lead: LeadDetail, senderName: string) {
  const first = lead.name.split(/\s+/)[0] ?? "";
  const values: Record<string, string> = {
    first_name: first,
    name: lead.name,
    company: lead.company ?? "your team",
    amount: lead.deal_value ? money(lead.deal_value) : "",
    sender_name: senderName,
  };
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, key: string) => values[key] ?? m);
}

export default function EmailComposer({ lead, settings, me, onSent }: { lead: LeadDetail; settings: AppSettings; me: User; onSent: () => void }) {
  const { data: status, isLoading } = useConnectors();
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [cc, setCc] = useState("");
  const templates: EmailTemplate[] = settings.email_templates ?? [];
  const send = useLeadMutation((b: Record<string, unknown>) => api<LeadDetail>(`/leads/${lead.id}/email`, { method: "POST", body: b }));
  const sender = status?.account?.display_name || me.full_name;
  const unknown = useMemo(() => [...`${subject} ${body}`.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]), [subject, body]);

  if (isLoading || !status) return <Spinner />;
  if (!lead.email)
    return <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">Add an email address in About to email this lead.</p>;
  if (!status.account)
    return (
      <div className="rounded-xl border border-harbour-200 bg-harbour-50 p-5 text-sm">
        <div className="flex items-center gap-2 font-semibold text-harbour-900">
          <Icon name="mail" /> Connect your email to send from ClientHarbour
        </div>
        <p className="mt-1 text-slate-600">
          Emails go out from your own address (Gmail, Outlook or any mailbox) and are saved on the lead's activity timeline.
        </p>
        <Link to="/connectors" className="btn-primary mt-3">
          Open Connectors
        </Link>
      </div>
    );

  function useTemplate(t: EmailTemplate) {
    setSubject(renderTemplate(t.subject, lead, sender));
    setBody(renderTemplate(t.body, lead, sender));
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        send.mutate(
          { subject, body, cc: cc || undefined },
          {
            onSuccess: () => {
              toast(`Email sent to ${lead.email} and logged`);
              setSubject("");
              setBody("");
              setCc("");
              onSent();
            },
            onError: errorToast,
          },
        );
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
        <span>
          From <b>{status.account.email}</b> ({status.account.provider === "gmail" ? "Gmail" : status.account.smtp_host}) to <b>{lead.email}</b>
        </span>
        {templates.length > 0 && (
          <select aria-label="Template" className="min-h-8 py-1 text-xs" value="" onChange={(e) => { const t = templates[Number(e.target.value)]; if (t) useTemplate(t); }}>
            <option value="">Use a template…</option>
            {templates.map((t, i) => (
              <option key={t.name} value={i}>{t.name}</option>
            ))}
          </select>
        )}
      </div>
      <Field label="Subject">
        <input required maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value.replace(/[\r\n]/g, " "))} />
      </Field>
      <Field label="Message">
        <textarea required rows={10} maxLength={20000} value={body} onChange={(e) => setBody(e.target.value)} />
      </Field>
      <Field label="Cc (optional)">
        <input type="email" value={cc} onChange={(e) => setCc(e.target.value)} />
      </Field>
      {unknown.length > 0 && <p className="text-xs text-amber-700">Fill in or remove: {unknown.map((u) => `{{${u}}}`).join(", ")}</p>}
      {status.account.last_error && <p className="text-xs text-red-700">Last problem: {status.account.last_error}</p>}
      <button className="btn-primary self-end" disabled={send.isPending || unknown.length > 0}>
        <Icon name="send" /> {send.isPending ? "Sending…" : "Send email"}
      </button>
    </form>
  );
}
