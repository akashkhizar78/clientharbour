import { useQueryClient } from "@tanstack/react-query";
import { useEffect, type ReactNode } from "react";
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { useMe, useSettings } from "./api/hooks";
import { LeadDrawerProvider } from "./components/drawer";
import Layout from "./components/Layout";
import { Spinner, Toaster } from "./components/ui";
import { setCurrency } from "./lib/format";
import { applyTheme, storedTheme } from "./lib/theme";
import Account from "./pages/Account";
import ActivityPage from "./pages/Activity";
import Board from "./pages/Board";
import DashboardPage from "./pages/Dashboard";
import ForecastPage from "./pages/Forecast";
import ConnectorsPage from "./pages/Connectors";
import ImportPage from "./pages/Import";
import LeadLog from "./pages/LeadLog";
import Login from "./pages/Login";
import HomePage from "./pages/Home";
import SettingsPage from "./pages/Settings";

function RequireAuth({ children }: { children: ReactNode }) {
  const { data: me, isLoading, isError } = useMe();
  const { data: settings } = useSettings();
  const qc = useQueryClient();
  const nav = useNavigate();

  useEffect(() => {
    const onUnauthorized = () => {
      qc.clear();
      nav("/login");
    };
    const onRefresh = () => qc.invalidateQueries();
    window.addEventListener("ch:unauthorized", onUnauthorized);
    window.addEventListener("ch:refresh", onRefresh);
    return () => {
      window.removeEventListener("ch:unauthorized", onUnauthorized);
      window.removeEventListener("ch:refresh", onRefresh);
    };
  }, [qc, nav]);

  useEffect(() => {
    if (!settings) return;
    setCurrency(settings.currency);
    if (!storedTheme()) applyTheme(settings.theme ?? "ember");
  }, [settings]);

  if (isLoading) return <Spinner />;
  if (isError || !me) return <Navigate to="/login" replace />;
  if (!settings) return <Spinner />;
  return <LeadDrawerProvider>{children}</LeadDrawerProvider>;
}

export default function App() {
  return (
    <BrowserRouter>
      <Toaster />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          element={
            <RequireAuth>
              <Layout />
            </RequireAuth>
          }
        >
          <Route index element={<HomePage />} />
          <Route path="board" element={<Board />} />
          <Route path="leads" element={<LeadLog />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="forecast" element={<ForecastPage />} />
          <Route path="activity" element={<ActivityPage />} />
          <Route path="import" element={<ImportPage />} />
          <Route path="connectors" element={<ConnectorsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="account" element={<Account />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
