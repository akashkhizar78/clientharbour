import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { api, qs } from "../api/client";
import { useMe, useUsers } from "../api/hooks";
import type { DailyRow } from "../api/types";
import { errorToast, Field, PageHeader, Spinner, toast } from "../components/ui";
import { dateShort, isoDate, pct } from "../lib/format";

export default function ActivityPage() {
  const { data: me } = useMe();
  const { data: users } = useUsers();
  const qc = useQueryClient();
  const privileged = me?.role === "admin" || me?.role === "manager";
  const [day, setDay] = useState(isoDate(new Date()));
  const [userId, setUserId] = useState<number | "">("");
  const [dials, setDials] = useState("");
  const [convos, setConvos] = useState("");
  const from = isoDate(new Date(Date.now() - 13 * 86_400_000));

  const { data: rows, isLoading } = useQuery({
    queryKey: ["daily", from],
    queryFn: () => api<DailyRow[]>(`/daily${qs({ date_from: from })}`),
  });
  const target = privileged ? userId || me?.id : me?.id;

  // Pre-fill when the day already has numbers
  useEffect(() => {
    const existing = rows?.find((r) => r.day === day && r.user_id === target);
    setDials(existing ? String(existing.dials) : "");
    setConvos(existing ? String(existing.conversations) : "");
  }, [day, target, rows]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    try {
      await api("/daily", { method: "PUT", body: { day, dials: Number(dials), conversations: Number(convos), user_id: target } });
      toast("Saved");
      qc.invalidateQueries({ queryKey: ["daily"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (err) {
      errorToast(err);
    }
  }

  const names = Object.fromEntries((users ?? []).map((u) => [u.id, u.full_name]));
  const step = (setter: (v: string) => void, v: string, by: number) => setter(String(Math.max(0, (Number(v) || 0) + by)));

  return (
    <>
      <PageHeader title="Daily activity" subtitle="Setters: log dials/DMs and conversations once a day. Takes 10 seconds." />
      <form onSubmit={submit} className="card mb-6 flex max-w-xl flex-col gap-4 p-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Day">
            <input type="date" value={day} max={isoDate(new Date())} onChange={(e) => setDay(e.target.value)} />
          </Field>
          {privileged && (
            <Field label="Setter">
              <select value={userId} onChange={(e) => setUserId(e.target.value ? Number(e.target.value) : "")} required>
                <option value="">Choose</option>
                {users?.filter((u) => u.role === "setter" && u.is_active).map((u) => (
                  <option key={u.id} value={u.id}>{u.full_name}</option>
                ))}
              </select>
            </Field>
          )}
        </div>
        {[
          ["Dials / DMs sent", dials, setDials],
          ["Conversations", convos, setConvos],
        ].map(([label, v, set]) => (
          <Field key={label as string} label={label as string}>
            <div className="flex items-center gap-2">
              <button type="button" className="btn-secondary w-11 shrink-0 text-lg" onClick={() => step(set as (v: string) => void, v as string, -1)} aria-label="minus one">−</button>
              <input type="number" inputMode="numeric" min="0" required className="min-w-0 flex-1 text-center text-lg font-semibold" value={v as string} onChange={(e) => (set as (v: string) => void)(e.target.value)} />
              <button type="button" className="btn-secondary w-11 shrink-0 text-lg" onClick={() => step(set as (v: string) => void, v as string, 1)} aria-label="plus one">+</button>
              <button type="button" className="btn-secondary w-12 shrink-0 px-1" onClick={() => step(set as (v: string) => void, v as string, 10)}>+10</button>
            </div>
          </Field>
        ))}
        <button className="btn-primary">Save day</button>
      </form>

      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">Last 14 days</h2>
      {isLoading ? (
        <Spinner />
      ) : (
        <div className="card max-w-xl divide-y divide-slate-100">
          {(rows ?? []).length === 0 && <p className="p-3 text-sm text-slate-500">Nothing logged yet.</p>}
          {rows?.map((r) => (
            <div key={`${r.user_id}-${r.day}`} className="flex items-center justify-between px-3 py-2 text-sm">
              <span>
                {dateShort(r.day)}
                {privileged && <span className="ml-2 text-slate-500">{names[r.user_id]}</span>}
              </span>
              <span className="tabular-nums text-slate-600">
                {r.dials} dials · {r.conversations} convos · {pct(r.dials ? r.conversations / r.dials : null)}
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
