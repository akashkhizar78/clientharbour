import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMe, useSettings, useUsers } from "../api/hooks";

export interface LeadFilterState {
  q: string;
  rep_id: number | "";
  source: string;
  flagged: boolean;
}

/** Filters live in the URL so a filtered view can be bookmarked or shared. */
export function useLeadFilterState(): [LeadFilterState, (f: LeadFilterState) => void] {
  const [params, setParams] = useSearchParams();
  const state: LeadFilterState = {
    q: params.get("q") ?? "",
    rep_id: params.get("rep") ? Number(params.get("rep")) : "",
    source: params.get("source") ?? "",
    flagged: params.get("flagged") === "1",
  };
  function set(f: LeadFilterState) {
    const p = new URLSearchParams(params);
    const put = (k: string, v: string) => (v ? p.set(k, v) : p.delete(k));
    put("q", f.q);
    put("rep", f.rep_id ? String(f.rep_id) : "");
    put("source", f.source);
    put("flagged", f.flagged ? "1" : "");
    setParams(p, { replace: true });
  }
  return [state, set];
}

export default function Filters({
  value,
  onChange,
  showFlagged = true,
  showSearch = true,
  className = "mb-4",
}: {
  value: LeadFilterState;
  onChange: (f: LeadFilterState) => void;
  showFlagged?: boolean;
  showSearch?: boolean;
  className?: string;
}) {
  const { data: settings } = useSettings();
  const { data: users } = useUsers();
  const { data: me } = useMe();
  const [q, setQ] = useState(value.q);
  const privileged = me?.role === "admin" || me?.role === "manager";

  useEffect(() => {
    const t = setTimeout(() => q !== value.q && onChange({ ...value, q }), 300);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`flex flex-wrap items-center gap-2 ${className}`}>
      {showSearch && (
      <input
        type="search"
        placeholder="Search name, company, email, phone"
        className="min-w-0 flex-1 sm:max-w-xs"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      )}
      {privileged && (
        <select
          aria-label="Rep"
          value={value.rep_id}
          onChange={(e) => onChange({ ...value, rep_id: e.target.value ? Number(e.target.value) : "" })}
        >
          <option value="">All reps</option>
          {users
            ?.filter((u) => u.role === "setter" || u.role === "closer")
            .map((u) => (
              <option key={u.id} value={u.id}>
                {u.full_name} ({u.role})
              </option>
            ))}
        </select>
      )}
      <select aria-label="Source" value={value.source} onChange={(e) => onChange({ ...value, source: e.target.value })}>
        <option value="">All lead sources</option>
        {settings?.sources.map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      {showFlagged && (
        <button
          type="button"
          onClick={() => onChange({ ...value, flagged: !value.flagged })}
          className={`btn border ${value.flagged ? "border-red-300 bg-red-50 text-red-700" : "border-slate-300 bg-surface text-slate-600"}`}
        >
          ⚠ At risk only
        </button>
      )}
    </div>
  );
}
