import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, qs } from "../api/client";
import { useMe, useUsers } from "../api/hooks";
import type { DailyRow } from "../api/types";
import { Empty, errorToast, Field, PageHeader, Spinner, Stat, toast } from "../components/ui";
import { dateShort, isoDate, num, pct } from "../lib/format";
import { useChartColors } from "../lib/theme";

const DAYS = 14;

export default function ActivityPage() {
  const { data: me } = useMe();
  const { data: users } = useUsers();
  const qc = useQueryClient();
  const colors = useChartColors();
  const privileged = me?.role === "admin" || me?.role === "manager";
  const [day, setDay] = useState(isoDate(new Date()));
  const [userId, setUserId] = useState<number | "">("");
  const [dials, setDials] = useState("");
  const [convos, setConvos] = useState("");
  const [viewSetter, setViewSetter] = useState<number | "">("");
  const from = isoDate(new Date(Date.now() - (DAYS - 1) * 86_400_000));

  const { data: rows, isLoading } = useQuery({
    queryKey: ["daily", from],
    queryFn: () => api<DailyRow[]>(`/daily${qs({ date_from: from })}`),
  });
  const target = privileged ? userId || undefined : me?.id;
  const setters = (users ?? []).filter((u) => u.role === "setter" && u.is_active);
  const names = Object.fromEntries((users ?? []).map((u) => [u.id, u.full_name]));

  // Pre-fill when the chosen day already has numbers
  useEffect(() => {
    const existing = rows?.find((r) => r.day === day && r.user_id === target);
    setDials(existing ? String(existing.dials) : "");
    setConvos(existing ? String(existing.conversations) : "");
  }, [day, target, rows]);

  const visible = useMemo(() => (rows ?? []).filter((r) => !viewSetter || r.user_id === viewSetter), [rows, viewSetter]);
  const totals = visible.reduce((t, r) => ({ dials: t.dials + r.dials, convos: t.convos + r.conversations }), { dials: 0, convos: 0 });
  const daysLogged = new Set(visible.map((r) => r.day)).size;
  const chart = useMemo(() => {
    const out: { day: string; dials: number; conversations: number }[] = [];
    for (let i = DAYS - 1; i >= 0; i--) {
      const d = isoDate(new Date(Date.now() - i * 86_400_000));
      const dayRows = visible.filter((r) => r.day === d);
      out.push({ day: d, dials: dayRows.reduce((s, r) => s + r.dials, 0), conversations: dayRows.reduce((s, r) => s + r.conversations, 0) });
    }
    return out;
  }, [visible]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await api("/daily", { method: "PUT", body: { day, dials: Number(dials), conversations: Number(convos), user_id: target } });
      toast("Saved");
      qc.invalidateQueries({ queryKey: ["daily"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["home"] });
    } catch (err) {
      errorToast(err);
    }
  }

  const step = (set: (v: string) => void, v: string, by: number) => set(String(Math.max(0, (Number(v) || 0) + by)));
  const counters: [string, string, (v: string) => void][] = [
    ["Calls / DMs made", dials, setDials],
    ["Conversations", convos, setConvos],
  ];

  return (
    <>
      <PageHeader title="Activities" subtitle="Setters log calls/DMs and conversations once a day. It feeds Conversations-to-Booked on the dashboard." />
      <div className="grid gap-6 lg:grid-cols-[minmax(320px,400px)_1fr]">
        {/* Input */}
        <form onSubmit={submit} className="card flex h-fit flex-col gap-4 p-5 lg:sticky lg:top-6">
          <div>
            <h2 className="font-semibold">Log a day</h2>
            <p className="text-xs text-slate-500">Saving the same day again updates it.</p>
          </div>
          <div className={`grid gap-3 ${privileged ? "grid-cols-2" : ""}`}>
            <Field label="Day">
              <input type="date" value={day} max={isoDate(new Date())} onChange={(e) => setDay(e.target.value)} />
            </Field>
            {privileged && (
              <Field label="Setter">
                <select value={userId} onChange={(e) => setUserId(e.target.value ? Number(e.target.value) : "")} required>
                  <option value="">Choose</option>
                  {setters.map((u) => (
                    <option key={u.id} value={u.id}>{u.full_name}</option>
                  ))}
                </select>
              </Field>
            )}
          </div>
          {counters.map(([label, v, set]) => (
            <Field key={label} label={label}>
              <div className="flex items-center gap-2">
                <button type="button" className="btn-secondary w-11 shrink-0 text-lg" onClick={() => step(set, v, -1)} aria-label={`${label} minus one`}>−</button>
                <input type="number" inputMode="numeric" min="0" required className="min-w-0 flex-1 text-center text-lg font-semibold" value={v} onChange={(e) => set(e.target.value)} />
                <button type="button" className="btn-secondary w-11 shrink-0 text-lg" onClick={() => step(set, v, 1)} aria-label={`${label} plus one`}>+</button>
                <button type="button" className="btn-secondary w-12 shrink-0 px-1" onClick={() => step(set, v, 10)}>+10</button>
              </div>
            </Field>
          ))}
          {Number(dials) > 0 && convos !== "" && (
            <p className="rounded-lg bg-harbour-50 px-3 py-2 text-sm text-harbour-900">
              {pct(Number(convos) / Number(dials))} of calls/DMs became conversations
            </p>
          )}
          <button className="btn-primary">Save day</button>
        </form>

        {/* Overview */}
        <div className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">
              Last {DAYS} days{viewSetter ? ` · ${names[viewSetter]}` : privileged ? " · whole team" : ""}
            </h2>
            {privileged && (
              <select aria-label="Show setter" value={viewSetter} onChange={(e) => setViewSetter(e.target.value ? Number(e.target.value) : "")}>
                <option value="">All setters</option>
                {setters.map((u) => (
                  <option key={u.id} value={u.id}>{u.full_name}</option>
                ))}
              </select>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
            <Stat label="Calls / DMs" value={num(totals.dials)} icon="phone" />
            <Stat label="Conversations" value={num(totals.convos)} icon="chat" />
            <Stat label="Connect rate" value={pct(totals.dials ? totals.convos / totals.dials : null)} icon="target" />
            <Stat label="Days logged" value={`${daysLogged} / ${DAYS}`} icon="calendar" />
          </div>
          <div className="card p-4">
            <div className="mb-1 text-sm font-medium">Calls/DMs and conversations per day</div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart} barGap={2} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#e2e8f0" strokeOpacity={0.6} />
                  <XAxis dataKey="day" tickFormatter={(d: string) => dateShort(d)} tickLine={false} axisLine={{ stroke: "#e2e8f0" }} tick={{ fontSize: 11, fill: "#64748b" }} minTickGap={12} />
                  <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "#64748b" }} />
                  <Tooltip labelFormatter={(d) => dateShort(String(d))} cursor={{ fill: "rgb(148 163 184 / 0.12)" }} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} formatter={(v) => <span style={{ color: "#334155" }}>{v}</span>} />
                  <Bar dataKey="dials" name="Calls / DMs" fill={colors.c1} radius={[4, 4, 0, 0]} maxBarSize={18} />
                  <Bar dataKey="conversations" name="Conversations" fill={colors.c2} radius={[4, 4, 0, 0]} maxBarSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          {isLoading ? (
            <Spinner />
          ) : visible.length === 0 ? (
            <Empty>Nothing logged in the last {DAYS} days.</Empty>
          ) : (
            <div className="card overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/60 text-left text-xs text-slate-500">
                    <th className="px-4 py-2.5 font-medium">Day</th>
                    {privileged && <th className="px-4 py-2.5 font-medium">Setter</th>}
                    <th className="px-4 py-2.5 text-right font-medium">Calls / DMs</th>
                    <th className="px-4 py-2.5 text-right font-medium">Conversations</th>
                    <th className="px-4 py-2.5 text-right font-medium">Connect rate</th>
                    <th className="px-4 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visible.map((r) => (
                    <tr key={`${r.user_id}-${r.day}`} className="hover:bg-harbour-50/50">
                      <td className="px-4 py-2">{new Date(`${r.day}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}</td>
                      {privileged && <td className="px-4 py-2">{names[r.user_id]}</td>}
                      <td className="px-4 py-2 text-right tabular-nums">{num(r.dials)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{num(r.conversations)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{pct(r.dials ? r.conversations / r.dials : null)}</td>
                      <td className="px-4 py-2 text-right">
                        <button
                          className="text-xs font-medium text-harbour-700 hover:underline"
                          onClick={() => {
                            setDay(r.day);
                            if (privileged) setUserId(r.user_id);
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
