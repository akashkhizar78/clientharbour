import { useQueryClient } from "@tanstack/react-query";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { api } from "../api/client";
import { useMe, useSettings } from "../api/hooks";
import { ROLE_LABELS } from "../lib/format";
import Icon from "./Icon";

type Item = { to: string; label: string; icon: string; roles?: string[]; mobile?: boolean };

const NAV: Item[] = [
  { to: "/", label: "My Day", icon: "sun", mobile: true },
  { to: "/board", label: "Board", icon: "board", mobile: true },
  { to: "/leads", label: "Lead Log", icon: "list", mobile: true },
  { to: "/dashboard", label: "Dashboard", icon: "chart", mobile: true },
  { to: "/forecast", label: "Forecast", icon: "trend" },
  { to: "/activity", label: "Daily Activity", icon: "pencil", mobile: true },
  { to: "/import", label: "Import", icon: "upload" },
  { to: "/settings", label: "Settings", icon: "gear", roles: ["admin", "manager"] },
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
      <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
        <div className="flex items-center gap-2 px-4 py-4">
          <img src="/favicon.svg" alt="" className="h-8 w-8" />
          <div className="leading-tight">
            <div className="font-semibold">ClientHarbour</div>
            {settings?.company_name && settings.company_name !== "ClientHarbour" && (
              <div className="text-xs text-slate-500">{settings.company_name}</div>
            )}
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5 px-2">
          {items.map((i) => (
            <NavLink
              key={i.to}
              to={i.to}
              end={i.to === "/"}
              className={({ isActive }) =>
                `flex min-h-10 items-center gap-2.5 rounded-lg px-3 text-sm ${
                  isActive ? "bg-harbour-50 font-medium text-harbour-800" : "text-slate-600 hover:bg-slate-50"
                }`
              }
            >
              <Icon name={i.icon} />
              {i.label}
            </NavLink>
          ))}
        </nav>
        {me && (
          <div className="border-t border-slate-200 p-3">
            <NavLink to="/account" className="block rounded-lg px-2 py-1.5 hover:bg-slate-50">
              <div className="truncate text-sm font-medium">{me.full_name}</div>
              <div className="text-xs text-slate-500">{ROLE_LABELS[me.role]}</div>
            </NavLink>
            <button className="btn-ghost mt-1 w-full justify-start" onClick={logout}>
              Sign out
            </button>
          </div>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-2 backdrop-blur md:hidden">
          <div className="flex items-center gap-2">
            <img src="/favicon.svg" alt="" className="h-7 w-7" />
            <span className="font-semibold">ClientHarbour</span>
          </div>
          <div className="flex items-center gap-1">
            {items
              .filter((i) => !i.mobile)
              .map((i) => (
                <NavLink key={i.to} to={i.to} className="btn-ghost px-2" title={i.label} aria-label={i.label}>
                  <Icon name={i.icon} className="h-5 w-5" />
                </NavLink>
              ))}
            <NavLink to="/account" className="btn-ghost px-2" aria-label="Account" title="Account">
              <Icon name="user" className="h-5 w-5" />
            </NavLink>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1500px] flex-1 px-3 pb-24 pt-4 sm:px-5 md:pb-8">
          <Outlet />
        </main>

        {/* Mobile bottom nav */}
        <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
          {items
            .filter((i) => i.mobile)
            .map((i) => (
              <NavLink
                key={i.to}
                to={i.to}
                end={i.to === "/"}
                className={({ isActive }) =>
                  `flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] ${
                    isActive ? "font-medium text-harbour-800" : "text-slate-500"
                  }`
                }
              >
                <Icon name={i.icon} className="h-5 w-5" />
                {i.label.replace("Daily ", "")}
              </NavLink>
            ))}
        </nav>
      </div>
    </div>
  );
}
