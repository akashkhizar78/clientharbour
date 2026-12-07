import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api/client";
import { useMe, useSettings } from "../api/hooks";
import Icon from "../components/Icon";
import { errorToast, Field, PageHeader, toast } from "../components/ui";
import { initials, ROLE_LABELS } from "../lib/format";
import { applyTheme, normalizeTheme, saveTheme, storedTheme, THEMES, type ThemeKey } from "../lib/theme";

export default function Account() {
  const { data: me } = useMe();
  const { data: settings } = useSettings();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [theme, setTheme] = useState<ThemeKey | null>(storedTheme());
  const active = theme ?? normalizeTheme(settings?.theme);

  useEffect(() => {
    applyTheme(active);
  }, [active]);

  function choose(key: ThemeKey | null) {
    saveTheme(key);
    setTheme(key);
    toast(key ? `${THEMES.find((t) => t.key === key)?.label} theme on` : "Using the team default theme");
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (next !== confirm) return errorToast(new Error("New passwords don't match"));
    try {
      await api("/auth/password", { method: "POST", body: { current_password: current, new_password: next } });
      toast("Password changed. Other devices were signed out.");
      setCurrent("");
      setNext("");
      setConfirm("");
    } catch (err) {
      errorToast(err);
    }
  }

  return (
    <>
      <PageHeader title="Your account" />
      <div className="grid gap-6 xl:grid-cols-[1fr_1fr]">
        <div className="flex flex-col gap-6">
          {me && (
            <div className="card flex items-center gap-4 p-5">
              <span className="hero flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-lg font-semibold text-white">{initials(me.full_name)}</span>
              <div className="min-w-0">
                <div className="truncate text-lg font-semibold">{me.full_name}</div>
                <div className="truncate text-sm text-slate-500">{me.email}</div>
                <span className="chip mt-1 bg-harbour-50 text-harbour-800">{ROLE_LABELS[me.role]}</span>
              </div>
            </div>
          )}

          <section className="card p-5">
            <div className="mb-4 flex items-center gap-2">
              <Icon name="palette" className="h-5 w-5 text-harbour-700" />
              <div>
                <h2 className="font-semibold">Appearance</h2>
                <p className="text-sm text-slate-500">Saved on this device only.</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 2xl:grid-cols-3">
              {THEMES.map((t) => (
                <button
                  key={t.key}
                  onClick={() => choose(t.key)}
                  className={`rounded-xl border p-3 text-left transition ${active === t.key ? "border-harbour-600 ring-2 ring-harbour-100" : "border-slate-200 hover:border-slate-300"}`}
                >
                  <div className="flex h-12 overflow-hidden rounded-lg">
                    {t.swatches.map((c) => (
                      <span key={c} className="flex-1" style={{ background: c }} />
                    ))}
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-sm font-medium">{t.label}</span>
                    {active === t.key && <Icon name="check" className="h-4 w-4 text-harbour-700" />}
                  </div>
                  <div className="text-xs text-slate-500">{t.credit}</div>
                </button>
              ))}
            </div>
            {theme && (
              <button className="btn-ghost mt-3" onClick={() => choose(null)}>
                Use the team default
              </button>
            )}
          </section>
        </div>

        <form onSubmit={submit} className="card flex h-fit flex-col gap-3 p-5">
          <div className="mb-1 flex items-center gap-2">
            <Icon name="shield" className="h-5 w-5 text-harbour-700" />
            <div>
              <h2 className="font-semibold">Change password</h2>
              <p className="text-sm text-slate-500">Other devices are signed out when you change it.</p>
            </div>
          </div>
          <Field label="Current password">
            <input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
          </Field>
          <Field label="New password" hint="At least 10 characters. A short sentence works well.">
            <input type="password" autoComplete="new-password" minLength={10} required value={next} onChange={(e) => setNext(e.target.value)} />
          </Field>
          <Field label="Repeat new password">
            <input type="password" autoComplete="new-password" minLength={10} required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </Field>
          <button className="btn-primary self-end">Change password</button>
        </form>
      </div>
    </>
  );
}
