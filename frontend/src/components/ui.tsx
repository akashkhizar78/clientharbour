import { useEffect, useState, type ReactNode } from "react";
import type { Flags, Lead } from "../api/types";
import Icon from "./Icon";

/* ---------------------------------------------------------------- toast */

type Toast = { id: number; text: string; tone: "ok" | "error" };
let listeners: ((t: Toast[]) => void)[] = [];
let toasts: Toast[] = [];

export function toast(text: string, tone: "ok" | "error" = "ok") {
  const t = { id: Date.now() + Math.random(), text, tone };
  toasts = [...toasts, t];
  listeners.forEach((l) => l(toasts));
  setTimeout(() => {
    toasts = toasts.filter((x) => x.id !== t.id);
    listeners.forEach((l) => l(toasts));
  }, 4000);
}

export function errorToast(e: unknown) {
  toast(e instanceof Error ? e.message : "Something went wrong", "error");
}

export function Toaster() {
  const [items, setItems] = useState<Toast[]>([]);
  useEffect(() => {
    listeners.push(setItems);
    return () => {
      listeners = listeners.filter((l) => l !== setItems);
    };
  }, []);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6">
      {items.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`pointer-events-auto max-w-md rounded-lg px-4 py-2.5 text-sm shadow-lg ${
            t.tone === "error" ? "bg-red-700 text-white" : "bg-slate-900 text-white"
          }`}
        >
          {t.text}
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- layout bits */

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-surface p-5 shadow-xl sm:rounded-2xl ${
          wide ? "sm:max-w-2xl" : "sm:max-w-md"
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold">{title}</h2>
          <button className="btn-ghost -mr-2 px-2" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div className="flex flex-col gap-1">
      <label>{label}</label>
      {children}
      {hint && <span className="text-xs text-slate-500">{hint}</span>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-slate-900 md:text-2xl">{title}</h1>
        {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Stat({
  label,
  value,
  sub,
  danger,
  icon,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  danger?: boolean;
  icon?: string;
}) {
  return (
    <div className={`card relative overflow-hidden p-3.5 ${danger ? "!border-red-200 !bg-red-50" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <div className={`text-xs font-medium ${danger ? "text-red-700" : "text-slate-500"}`}>{label}</div>
        {icon && (
          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${danger ? "bg-red-100 text-red-700" : "bg-harbour-50 text-harbour-700"}`}>
            <Icon name={icon} className="h-4 w-4" />
          </span>
        )}
      </div>
      <div className={`mt-1 text-xl font-semibold tabular-nums ${danger ? "text-red-700" : "text-slate-900"}`}>{value}</div>
      {sub && <div className={`mt-0.5 text-xs ${danger ? "text-red-600" : "text-slate-500"}`}>{sub}</div>}
    </div>
  );
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="mb-6">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{children}</div>;
}

export function Spinner() {
  return (
    <div className="flex justify-center p-10">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-slate-300 border-t-harbour-700" />
    </div>
  );
}

/* ---------------------------------------------------------------- lead bits */

export function hasFlag(f: Flags) {
  return f.booking_lag || f.aging || f.deposit_unpaid;
}

export function FlagPills({ flags }: { flags: Flags }) {
  if (!hasFlag(flags)) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {flags.reasons.map((r) => (
        <span key={r} className="chip bg-red-50 text-red-700 ring-1 ring-red-200">
          ⚠ {r}
        </span>
      ))}
    </div>
  );
}

const STATUS_TONE: Record<string, string> = {
  new: "bg-slate-100 text-slate-700",
  proposal: "bg-indigo-50 text-indigo-700",
  deposit: "bg-amber-50 text-amber-800",
  follow_up: "bg-sky-50 text-sky-800",
  meeting_follow_up: "bg-cyan-50 text-cyan-800",
  won: "bg-emerald-50 text-emerald-700",
  lost: "bg-slate-200 text-slate-600",
};

export function StatusChip({ lead, labels }: { lead: Pick<Lead, "status">; labels: Record<string, string> }) {
  return <span className={`chip ${STATUS_TONE[lead.status]}`}>{labels[lead.status] ?? lead.status}</span>;
}

export function Avatar({ name, tone = "slate" }: { name: string | null; tone?: "slate" | "harbour" }) {
  const init = (name ?? "?")
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return (
    <span
      title={name ?? "Unassigned"}
      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold ${
        tone === "harbour" ? "bg-harbour-100 text-harbour-800" : "bg-slate-200 text-slate-700"
      }`}
    >
      {init || "?"}
    </span>
  );
}
