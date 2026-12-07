import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import { useConnectors, useMe, useSettings } from "../api/hooks";
import Icon from "../components/Icon";
import { errorToast, Field, PageHeader, Spinner, toast } from "../components/ui";
import { dateTime } from "../lib/format";

type Preset = { label: string; host: string; port: number; security: "starttls" | "ssl"; help: string };

// Same presets the big mail clients use. Gmail and Outlook need an app password, not the normal one.
const PRESETS: Preset[] = [
  { label: "Gmail (app password)", host: "smtp.gmail.com", port: 587, security: "starttls", help: "Google Account > Security > 2-Step Verification > App passwords." },
  { label: "Outlook / Microsoft 365", host: "smtp.office365.com", port: 587, security: "starttls", help: "Your admin must allow SMTP AUTH for your mailbox." },
  { label: "Zoho Mail", host: "smtp.zoho.eu", port: 465, security: "ssl", help: "Use smtp.zoho.com outside Europe. Create an app password in Zoho." },
  { label: "Other", host: "", port: 587, security: "starttls", help: "Ask your email provider for the SMTP server, port and security." },
];

function Card({ icon, title, badge, children }: { icon: ReactNode; title: string; badge?: ReactNode; children: ReactNode }) {
  return (
    <section className="card p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-lg bg-harbour-50 text-harbour-700">{icon}</div>
          <h2 className="font-semibold text-slate-900">{title}</h2>
        </div>
        {badge}
      </div>
      <div className="mt-3 text-sm text-slate-600">{children}</div>
    </section>
  );
}

const Connected = () => <span className="chip bg-emerald-50 text-emerald-700">Connected</span>;
const BuiltIn = () => <span className="chip bg-slate-100 text-slate-600">Built in</span>;

export default function ConnectorsPage() {
  const { data: status, isLoading } = useConnectors();
  const { data: me } = useMe();
  const { data: settings } = useSettings();
  const qc = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [showSmtp, setShowSmtp] = useState(false);

  // Google sends the browser back with ?connected=gmail or ?error=...
  useEffect(() => {
    const ok = params.get("connected");
    const err = params.get("error");
    if (ok) toast("Gmail connected. You can now email leads from their card.");
    if (err) toast(err === "cancelled" ? "Gmail connection was cancelled" : err, "error");
    if (ok || err) {
      setParams({}, { replace: true });
      qc.invalidateQueries({ queryKey: ["connectors"] });
    }
  }, [params, setParams, qc]);

  if (isLoading || !status) return <Spinner />;
  const acct = status.account;

  async function act(fn: () => Promise<unknown>, done?: string) {
    setBusy(true);
    try {
      await fn();
      if (done) toast(done);
      qc.invalidateQueries({ queryKey: ["connectors"] });
    } catch (e) {
      errorToast(e);
    } finally {
      setBusy(false);
    }
  }

  const connectGmail = () =>
    act(async () => {
      const { url } = await api<{ url: string }>("/connectors/gmail/start", { method: "POST" });
      window.location.assign(url);
    });

  const aiLabel = { off: "Off", ollama: "Ollama (on your server)", anthropic: "Claude API" }[settings?.ai_provider ?? "off"];

  return (
    <div>
      <PageHeader title="Connectors" subtitle="Connect your own inbox to email leads from ClientHarbour. Each person connects their own account." />

      {!status.encryption_ready && (
        <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          Email connectors are switched off because <code>SECRET_KEY</code> is missing or shorter than 32 characters in the server's <code>.env</code> file.
          Ask your administrator to follow <b>Step 4</b> of the install guide.
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-5">
          <Card icon={<Icon name="mail" />} title="Email" badge={acct ? <Connected /> : null}>
            {acct ? (
              <div className="flex flex-col gap-3">
                <div className="rounded-lg bg-slate-50 p-3">
                  <div className="font-medium text-slate-900">{acct.email}</div>
                  <div className="text-xs text-slate-500">
                    {acct.provider === "gmail" ? "Gmail (Google sign-in)" : `SMTP via ${acct.smtp_host}`} · connected {dateTime(acct.connected_at)}
                    {acct.last_used_at && <> · last email {dateTime(acct.last_used_at)}</>}
                  </div>
                  {acct.last_error && <div className="mt-1 text-xs text-red-700">Last problem: {acct.last_error}</div>}
                </div>
                <p>Open any lead and use the <b>Email</b> tab. Sent emails are saved on the lead's timeline and update Last contacted.</p>
                <div className="flex flex-wrap gap-2">
                  <button className="btn-secondary" disabled={busy} onClick={() => act(() => api("/connectors/email/test", { method: "POST" }), `Test email sent to ${me?.email}`)}>
                    <Icon name="send" /> Send me a test email
                  </button>
                  <button className="btn-danger" disabled={busy} onClick={() => act(() => api("/connectors/email", { method: "DELETE" }), "Email disconnected")}>
                    Disconnect
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <div className="rounded-lg border border-slate-200 p-4">
                  <div className="font-medium text-slate-900">Gmail or Google Workspace</div>
                  <p className="mt-1">Sign in with Google. ClientHarbour only asks for permission to <b>send</b> email. It cannot read your inbox.</p>
                  {status.gmail_available ? (
                    <button className="btn-primary mt-3" disabled={busy || !status.encryption_ready} onClick={connectGmail}>
                      Connect Gmail
                    </button>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">
                      Not set up on this server yet. An administrator adds a Google OAuth client (install guide, "Connect Gmail"), with this redirect address:
                      <code className="mt-1 block break-all rounded bg-slate-100 p-1.5">{status.redirect_uri}</code>
                    </p>
                  )}
                </div>
                <div className="rounded-lg border border-slate-200 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-medium text-slate-900">Outlook, Zoho or any other mailbox (SMTP)</div>
                    {!showSmtp && (
                      <button className="btn-secondary" disabled={!status.encryption_ready} onClick={() => setShowSmtp(true)}>
                        Set up
                      </button>
                    )}
                  </div>
                  <p className="mt-1">Works with almost every email provider, using an app password.</p>
                  {showSmtp && <SmtpForm defaultEmail={me?.email ?? ""} defaultName={me?.full_name ?? ""} onDone={() => setShowSmtp(false)} />}
                </div>
              </div>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-5">
          <Card icon={<Icon name="link" />} title="LinkedIn" badge={<BuiltIn />}>
            Save a lead's LinkedIn profile URL, open it in one click, and log LinkedIn messages with <b>Log activity › LinkedIn</b>. "LinkedIn" is also a lead source.
            <p className="mt-2 text-xs text-slate-500">LinkedIn does not let other tools send messages for you, so messages are sent in LinkedIn and logged here.</p>
          </Card>
          <Card icon={<Icon name="grid" />} title="Google Sheets" badge={<BuiltIn />}>
            Import leads straight from a Google Sheets link. Set the sheet to "Anyone with the link can view" first.
            <div className="mt-3">
              <Link to="/import" className="btn-secondary">Open Import</Link>
            </div>
          </Card>
          <Card icon={<Icon name="sparkle" />} title="AI assistant" badge={<span className="chip bg-slate-100 text-slate-600">{aiLabel}</span>}>
            Turns call notes into lead fields and writes a weekly insight. Off by default. An admin chooses Ollama (nothing leaves your server) or the Claude API in Settings.
          </Card>
        </div>
      </div>
    </div>
  );
}

function SmtpForm({ defaultEmail, defaultName, onDone }: { defaultEmail: string; defaultName: string; onDone: () => void }) {
  const qc = useQueryClient();
  const [preset, setPreset] = useState(0);
  const [f, setF] = useState({ host: PRESETS[0].host, port: PRESETS[0].port, security: PRESETS[0].security, username: defaultEmail, password: "", from_email: defaultEmail, from_name: defaultName });
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));

  function choose(i: number) {
    setPreset(i);
    const p = PRESETS[i];
    setF((x) => ({ ...x, host: p.host, port: p.port, security: p.security }));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/connectors/smtp", { method: "POST", body: { ...f, from_name: f.from_name || null } });
      toast("Email connected. We signed in to your mail server successfully.");
      qc.invalidateQueries({ queryKey: ["connectors"] });
      onDone();
    } catch (err) {
      errorToast(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Field label="Provider" hint={PRESETS[preset].help}>
          <select value={preset} onChange={(e) => choose(Number(e.target.value))}>
            {PRESETS.map((p, i) => (
              <option key={p.label} value={i}>{p.label}</option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="SMTP server">
        <input required value={f.host} onChange={(e) => set("host", e.target.value.trim())} placeholder="smtp.example.com" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Port">
          <input required type="number" min={1} max={65535} value={f.port} onChange={(e) => set("port", Number(e.target.value))} />
        </Field>
        <Field label="Security">
          <select value={f.security} onChange={(e) => set("security", e.target.value as "starttls" | "ssl")}>
            <option value="starttls">STARTTLS</option>
            <option value="ssl">SSL/TLS</option>
          </select>
        </Field>
      </div>
      <Field label="Username">
        <input required autoComplete="off" value={f.username} onChange={(e) => set("username", e.target.value)} />
      </Field>
      <Field label="App password">
        <input required type="password" autoComplete="new-password" value={f.password} onChange={(e) => set("password", e.target.value)} />
      </Field>
      <Field label="Send from (email)">
        <input required type="email" value={f.from_email} onChange={(e) => set("from_email", e.target.value)} />
      </Field>
      <Field label="Send from (name)">
        <input value={f.from_name} maxLength={120} onChange={(e) => set("from_name", e.target.value)} />
      </Field>
      <p className="text-xs text-slate-500 sm:col-span-2">The password is encrypted before it is saved and is never shown again.</p>
      <div className="flex gap-2 sm:col-span-2">
        <button className="btn-primary" disabled={busy}>{busy ? "Checking…" : "Connect"}</button>
        <button type="button" className="btn-ghost" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}
