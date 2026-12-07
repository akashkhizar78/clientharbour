let currency = "EUR";
export function setCurrency(c: string) {
  currency = c;
}

export function money(v: number | null | undefined, opts: { compact?: boolean } = {}): string {
  if (v === null || v === undefined) return "n/a";
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: opts.compact || Math.abs(v) >= 1000 ? 0 : 2,
    notation: opts.compact && Math.abs(v) >= 100_000 ? "compact" : "standard",
  }).format(v);
}

export function pct(v: number | null | undefined, digits = 0): string {
  if (v === null || v === undefined) return "n/a";
  return `${(v * 100).toFixed(digits)}%`;
}

export function num(v: number | null | undefined, digits = 0): string {
  if (v === null || v === undefined) return "n/a";
  return v.toLocaleString(undefined, { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

/** Backend sends naive UTC ISO strings. Treat them as UTC. */
export function parseUtc(s: string | null | undefined): Date | null {
  if (!s) return null;
  return new Date(/[zZ]|[+-]\d\d:\d\d$/.test(s) ? s : `${s}Z`);
}

export function dateShort(s: string | null | undefined): string {
  const d = s && s.length === 10 ? new Date(`${s}T00:00:00`) : parseUtc(s);
  return d ? d.toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "";
}

export function dateTime(s: string | null | undefined): string {
  const d = parseUtc(s);
  return d
    ? d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : "";
}

export function timeOnly(s: string | null | undefined): string {
  const d = parseUtc(s);
  return d ? d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }) : "";
}

export function daysAgo(s: string | null | undefined): number | null {
  const d = parseUtc(s);
  return d ? Math.floor((Date.now() - d.getTime()) / 86_400_000) : null;
}

export function relative(s: string | null | undefined): string {
  const n = daysAgo(s);
  if (n === null) return "never";
  if (n <= 0) return "today";
  if (n === 1) return "yesterday";
  return `${n}d ago`;
}

/** Value for <input type="datetime-local"> in local time. */
export function toLocalInput(s: string | null | undefined): string {
  const d = parseUtc(s);
  if (!d) return "";
  const off = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - off).toISOString().slice(0, 16);
}

/** datetime-local value (local time) to ISO with offset, which the API converts to UTC. */
export function fromLocalInput(v: string): string | null {
  return v ? new Date(v).toISOString() : null;
}

export function isoDate(d: Date): string {
  const off = d.getTimezoneOffset() * 60_000;
  return new Date(d.getTime() - off).toISOString().slice(0, 10);
}

export function monthStart(d = new Date()): string {
  return isoDate(new Date(d.getFullYear(), d.getMonth(), 1));
}

export const MEETING_LABELS: Record<string, string> = {
  scheduled: "Scheduled",
  show: "Show",
  no_show: "No-Show",
  rescheduled_us: "Rescheduled By Us",
  rescheduled_them: "Rescheduled By Them",
  cancelled: "Cancel",
  dq: "DQ",
};

export const SALE_TYPE_LABELS: Record<string, string> = { one_call: "1-Call Sale", follow_up: "Follow-Up Sale" };

export const ROLE_LABELS: Record<string, string> = {
  admin: "Admin",
  manager: "Manager",
  setter: "Setter",
  closer: "Closer",
};

export function initials(name: string | null | undefined): string {
  if (!name) return "?";
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}
