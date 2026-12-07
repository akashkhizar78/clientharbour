import { useQueryClient } from "@tanstack/react-query";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useMe, useSettings } from "../api/hooks";
import { initials, ROLE_LABELS } from "../lib/format";
import Icon from "./Icon";

type Item = { to: string; label: string; icon: string; roles?: string[]; mobile?: boolean; group: "work" | "insight" | "admin" };

const NAV: Item[] = [
  { to: "/", label: "Home", icon: "home", mobile: true, group: "work" },
  { to: "/board", label: "Pipeline", icon: "board", mobile: true, group: "work" },
  { to: "/leads", label: "Leads", icon: "list", mobile: true, group: "work" },
  { to: "/activity", label: "Activities", icon: "pencil", mobile: true, group: "work" },
  { to: "/dashboard", label: "Dashboard", icon: "chart", mobile: true, group: "insight" },
  { to: "/forecast", label: "Forecast", icon: "trend", group: "insight" },
  { to: "/import", label: "Import", icon: "upload", group: "admin" },
  { to: "/connectors", label: "Connectors", icon: "plug", group: "admin" },
  { to: "/settings", label: "Settings", icon: "gear", roles: ["admin", "manager"], group: "admin" },
];

const GROUPS: { key: Item["group"]; label: string }[] = [
  { key: "work", label: "Work" },
  { key: "insight", label: "Insights" },
  { key: "admin", label: "Manage" },
];

export default function Layout() {
  const { data: me } = useMe();
  const { data: settings } = useSettings();
  const qc = useQueryClient();
  const nav = useNavigate();
  const items = NAV.filter((i) => !i.roles || (me && i.roles.includes(me.role)));

  async function logout() {
    await api("/auth/logout", { method: "POST" }).catch(() => undefined);
    qc.clear();
    nav("/login");
  }

  return (
    <div className="flex min-h-dvh">
      {/* Desktop sidebar */}
      <aside className="sidebar sticky top-0 hidden h-dvh w-60 shrink-0 flex-col text-side-fg md:flex">
        <div className="flex items-center gap-2.5 px-5 pb-6 pt-5">
          <img src="/favicon.svg" alt="" className="h-9 w-9 rounded-lg ring-1 ring-white/10" />
          <div className="leading-tight">
            <div className="font-semibold tracking-tight text-white">ClientHarbour</div>
            <div className="text-xs text-side-muted">{settings && settings.company_name !== "ClientHarbour" ? settings.company_name : "Sales tracker"}</div>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-5 overflow-y-auto px-3">
          {GROUPS.map((g) => {
            const groupItems = items.filter((i) => i.group === g.key);
            if (!groupItems.length) return null;
            return (
              <div key={g.key}>
                <div className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-side-muted">{g.label}</div>
                <div className="flex flex-col gap-0.5">
                  {groupItems.map((i) => (
                    <NavLink
                      key={i.to}
                      to={i.to}
                      end={i.to === "/"}
                      className={({ isActive }) =>
                        `relative flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm transition ${
                          isActive ? "bg-side-active font-medium text-white" : "text-side-fg/80 hover:bg-white/5 hover:text-white"
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          {isActive && <span className="absolute inset-y-2 left-0 w-1 rounded-r bg-side-active-fg" />}
                          <Icon name={i.icon} className={`h-[18px] w-[18px] ${isActive ? "text-side-active-fg" : ""}`} />
                          {i.label}
                        </>
                      )}
                    </NavLink>
                  ))}
                </div>
              </div>
            );
          })}
        </nav>
        {me && (
          <div className="m-3 rounded-xl bg-white/5 p-2.5">
            <NavLink to="/account" className="flex items-center gap-2.5 rounded-lg p-1 hover:bg-white/5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-side-active text-sm font-semibold text-side-active-fg">
                {initials(me.full_name)}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-white">{me.full_name}</span>
                <span className="block text-xs text-side-muted">{ROLE_LABELS[me.role]}</span>
              </span>
            </NavLink>
            <button className="mt-1.5 flex min-h-9 w-full items-center rounded-lg px-2 text-sm text-side-muted hover:bg-white/5 hover:text-white" onClick={logout}>
              Sign out
            </button>
          </div>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="sidebar sticky top-0 z-30 flex items-center justify-between px-4 py-2 text-side-fg md:hidden">
          <div className="flex items-center gap-2">
            <img src="/favicon.svg" alt="" className="h-7 w-7 rounded-md" />
            <span className="font-semibold text-white">ClientHarbour</span>
          </div>
          <div className="flex items-center">
            {items
              .filter((i) => !i.mobile)
              .map((i) => (
                <NavLink key={i.to} to={i.to} className={({ isActive }) => `rounded-lg p-2.5 ${isActive ? "text-side-active-fg" : "text-side-fg/80"}`} title={i.label} aria-label={i.label}>
                  <Icon name={i.icon} className="h-5 w-5" />
                </NavLink>
              ))}
            <NavLink to="/account" className={({ isActive }) => `rounded-lg p-2.5 ${isActive ? "text-side-active-fg" : "text-side-fg/80"}`} aria-label="Account" title="Account">
              <Icon name="user" className="h-5 w-5" />
            </NavLink>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1600px] flex-1 px-3 pb-24 pt-5 sm:px-6 md:pb-10 md:pt-7 lg:px-8">
          <Outlet />
        </main>

        {/* Mobile bottom nav */}
        <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
          {items
            .filter((i) => i.mobile)
            .map((i) => (
              <NavLink
                key={i.to}
                to={i.to}
                end={i.to === "/"}
                className={({ isActive }) =>
                  `flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] ${isActive ? "font-semibold text-harbour-700" : "text-slate-500"}`
                }
              >
                <Icon name={i.icon} className="h-5 w-5" />
                {i.label}
              </NavLink>
            ))}
        </nav>
      </div>
    </div>
  );
}
