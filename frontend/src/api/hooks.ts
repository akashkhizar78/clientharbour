import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, qs } from "./client";
import type {
  AIStatus,
  AppSettings,
  ConnectorStatus,
  Dashboard,
  Forecast,
  Lead,
  LeadDetail,
  HomeSnapshot,
  MyDay,
  User,
  UserBrief,
} from "./types";

export const useMe = () =>
  useQuery({ queryKey: ["me"], queryFn: () => api<User>("/auth/me"), retry: false, staleTime: 60_000 });

export const useSettings = () =>
  useQuery({ queryKey: ["settings"], queryFn: () => api<AppSettings>("/settings"), staleTime: 60_000 });

export const useUsers = () =>
  useQuery({ queryKey: ["users"], queryFn: () => api<UserBrief[]>("/users"), staleTime: 60_000 });

export const useAIStatus = () =>
  useQuery({ queryKey: ["ai-status"], queryFn: () => api<AIStatus>("/ai/status"), staleTime: 60_000 });

export interface LeadFilters {
  status?: string;
  source?: string;
  rep_id?: number | "";
  q?: string;
  flagged?: boolean;
  board?: boolean;
  date_from?: string;
  date_to?: string;
}

export const useLeads = (f: LeadFilters) =>
  useQuery({
    queryKey: ["leads", f],
    queryFn: () => api<Lead[]>(`/leads${qs({ ...f })}`),
    placeholderData: (prev) => prev,
  });

export const useLead = (id: number | null) =>
  useQuery({
    queryKey: ["lead", id],
    queryFn: () => api<LeadDetail>(`/leads/${id}`),
    enabled: id !== null,
  });

export interface DashFilters {
  date_from: string;
  date_to: string;
  rep_id?: number | "";
  source?: string;
}

export const useDashboard = (f: DashFilters) =>
  useQuery({
    queryKey: ["dashboard", f],
    queryFn: () => api<Dashboard>(`/dashboard${qs({ ...f })}`),
    placeholderData: (prev) => prev,
  });

export const useForecast = (f: { rep_id?: number | ""; source?: string }) =>
  useQuery({ queryKey: ["forecast", f], queryFn: () => api<Forecast>(`/forecast${qs({ ...f })}`) });

export const useMyDay = () =>
  useQuery({
    queryKey: ["my-day"],
    queryFn: () => api<MyDay>(`/my-day${qs({ tz_offset: -new Date().getTimezoneOffset() })}`),
  });

/** Any write to a lead refreshes every view that derives from it. */
export function useLeadMutation<TVars>(fn: (vars: TVars) => Promise<LeadDetail>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (lead) => {
      qc.setQueryData(["lead", lead.id], lead);
      for (const key of ["leads", "dashboard", "forecast", "my-day", "home"]) {
        qc.invalidateQueries({ queryKey: [key] });
      }
    },
  });
}

export const useHome = () =>
  useQuery({
    queryKey: ["home"],
    queryFn: () => api<HomeSnapshot>(`/home${qs({ tz_offset: -new Date().getTimezoneOffset() })}`),
  });

export const useConnectors = () =>
  useQuery({ queryKey: ["connectors"], queryFn: () => api<ConnectorStatus>("/connectors") });
