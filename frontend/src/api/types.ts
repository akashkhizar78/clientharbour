// Mirrors backend/app/schemas.py. Keep in sync.

export type Role = "admin" | "manager" | "setter" | "closer";
export type Status = "new" | "proposal" | "deposit" | "follow_up" | "meeting_follow_up" | "won" | "lost";
export type MeetingStatus =
  | "scheduled"
  | "show"
  | "no_show"
  | "rescheduled_us"
  | "rescheduled_them"
  | "cancelled"
  | "dq";
export type SaleType = "one_call" | "follow_up";
export type PaymentKind = "deposit" | "payment" | "refund";
export type TouchKind = "note" | "call" | "email" | "dm" | "linkedin";

export const STATUSES: Status[] = ["new", "proposal", "deposit", "follow_up", "meeting_follow_up", "won", "lost"];

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  default_commission_pct: number;
}

export interface UserBrief {
  id: number;
  full_name: string;
  role: Role;
  is_active: boolean;
}

export interface MeetingBrief {
  id: number;
  booked_at: string;
  scheduled_for: string;
  status: MeetingStatus;
  booking_lag_days: number;
}

export interface Flags {
  booking_lag: boolean;
  aging: boolean;
  deposit_unpaid: boolean;
  reasons: string[];
}

export interface Lead {
  id: number;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  linkedin_url: string | null;
  source: string | null;
  setter_id: number | null;
  closer_id: number | null;
  setter_name: string | null;
  closer_name: string | null;
  status: Status;
  position: number;
  created_at: string;
  updated_at: string;
  first_contact_at: string | null;
  last_touch_at: string | null;
  won_at: string | null;
  lost_at: string | null;
  offer_made: boolean | null;
  sale_type: SaleType | null;
  loss_reason: string | null;
  deal_value: number | null;
  setter_commission_pct: number | null;
  closer_commission_pct: number | null;
  custom_fields: Record<string, string | number | null>;
  meeting: MeetingBrief | null;
  meeting_count: number;
  deposits: number;
  cash_collected: number;
  refunds: number;
  balance_due: number | null;
  paid_in_full_on: string | null;
  days_to_collect: number | null;
  setter_earnings: number | null;
  closer_earnings: number | null;
  speed_to_lead_minutes: number | null;
  flags: Flags;
}

export interface Payment {
  id: number;
  kind: PaymentKind;
  amount: number;
  paid_on: string;
  note: string | null;
}

export interface ActivityItem {
  id: number;
  kind: string;
  body: string;
  created_at: string;
  user_name: string | null;
}

export interface LeadDetail extends Lead {
  meetings: MeetingBrief[];
  payments: Payment[];
  activities: ActivityItem[];
}

export interface CustomFieldDef {
  key: string;
  label: string;
  type: "text" | "number" | "date" | "select";
  options: string[];
}

export interface AppSettings {
  company_name: string;
  theme: string;
  currency: string;
  sources: string[];
  loss_reasons: string[];
  status_labels: Record<Status, string>;
  booking_lag_days: number;
  aging_days: number;
  deposit_unpaid_days: number;
  commission_base: "cash" | "deal_value";
  default_setter_commission_pct: number;
  default_closer_commission_pct: number;
  projection_min_calls: number;
  projection_history_days: number;
  projection_spread_pct: number;
  default_show_rate: number;
  default_offer_rate: number;
  default_close_on_offer_rate: number;
  default_follow_up_close_rate: number;
  default_avg_deal_size: number;
  default_upfront_cash_ratio: number;
  default_balance_collection_rate: number;
  ai_provider: "off" | "ollama" | "anthropic" | null;
  email_templates: EmailTemplate[];
  custom_fields: CustomFieldDef[];
}

export interface SetterMetrics {
  dials: number;
  conversations: number;
  booked: number;
  conversation_to_booked: number | null;
  speed_to_lead_minutes: number | null;
  booking_lag_days: number | null;
  meetings_set: number;
  calls_scheduled: number;
  calls_taken: number;
  declines: number;
  cancels: number;
  no_shows: number;
  rescheduled: number;
  show_up_rate: number | null;
  dq: number;
  dq_rate: number | null;
}

export interface CloserMetrics {
  calls_taken: number;
  offers_made: number;
  offer_rate: number | null;
  sales: number;
  close_rate: number | null;
  close_rate_on_offers: number | null;
  one_call_sales: number;
  follow_up_sales: number;
  revenue: number;
  avg_deal_size: number | null;
  revenue_per_call: number | null;
}

export interface Dashboard {
  filters: { date_from: string; date_to: string; rep_id: number | null; source: string | null };
  setters: { total: SetterMetrics; rows: (SetterMetrics & { user_id: number; name: string })[] };
  closers: {
    total: CloserMetrics;
    rows: (CloserMetrics & { user_id: number; name: string })[];
    follow_up_aging: number;
  };
  loss_reasons: { reason: string; count: number }[];
  money: {
    deposits_count: number;
    deposits_total: number;
    total_sales: number;
    revenue_generated: number;
    cash_collected: number;
    deposit_to_pif_rate: number | null;
    avg_days_to_collect: number | null;
    refunds_total: number;
    net_revenue: number;
    revenue_goal: number | null;
    goal_completion: number | null;
    commissions: { user_id: number; name: string; amount: number }[];
  };
  trend: { period: string; revenue: number; cash: number }[];
  leaks: { booking_lag: number; aging: number; deposit_unpaid: number };
}

export interface ForecastInput {
  value: number;
  source: "history" | "default";
}

export interface Forecast {
  month: string;
  days_left: number;
  uses_history: boolean;
  history_calls: number;
  min_calls_for_history: number;
  inputs: Record<
    | "show_rate"
    | "offer_rate"
    | "close_on_offer_rate"
    | "follow_up_close_rate"
    | "avg_deal_size"
    | "upfront_cash_ratio"
    | "balance_collection_rate",
    ForecastInput
  >;
  pipeline: { meetings_scheduled_rest_of_month: number; open_follow_ups: number; open_balance: number };
  month_to_date: { revenue: number; cash: number };
  goal: number | null;
  scenarios: Record<
    "best" | "expected" | "worst",
    { expected_new_sales: number; revenue: number; cash: number; goal_completion: number | null }
  >;
}

export interface MyDay {
  meetings_today: { meeting: MeetingBrief; lead: Lead }[];
  follow_ups_due: Lead[];
  flagged: Lead[];
  uncontacted: Lead[];
}

export interface DailyRow {
  user_id: number;
  day: string;
  dials: number;
  conversations: number;
}

export interface Goal {
  month: string;
  amount: number;
  user_id: number | null;
  user_name?: string | null;
}

export interface AIStatus {
  provider: "off" | "ollama" | "anthropic";
  model: string | null;
  leaves_server: boolean;
  anthropic_key_configured: boolean;
}

export interface AISuggestion {
  summary: string;
  meeting_status: MeetingStatus | null;
  offer_made: boolean | null;
  sale_type: SaleType | null;
  outcome: "won" | "lost" | "follow_up" | "deposit" | null;
  loss_reason: string | null;
  next_step: string;
}

export interface WeeklyInsight {
  provider: string;
  bullets: string[];
  error?: string;
}

export interface ImportColumn {
  header: string;
  field: string; // a field key, "custom:<key>" or "skip"
  method: "name" | "values" | null;
  samples: string[];
}

export interface ImportResult {
  total_rows: number;
  ready: number;
  created: number;
  duplicates: { row: number; name: string; email: string | null; phone: string | null }[];
  errors: { row: number; message: string }[];
  unmatched_columns: string[];
  columns: ImportColumn[];
  dry_run: boolean;
  source: "file" | "paste" | "google_sheets";
}

export interface EmailTemplate {
  name: string;
  subject: string;
  body: string;
}

export interface ConnectorStatus {
  encryption_ready: boolean;
  gmail_available: boolean;
  redirect_uri: string;
  account: {
    provider: "gmail" | "smtp";
    email: string;
    display_name: string | null;
    smtp_host: string | null;
    connected_at: string;
    last_used_at: string | null;
    last_error: string | null;
  } | null;
}

export interface AuditRow {
  id: number;
  created_at: string;
  user: string | null;
  action: string;
  entity: string | null;
  entity_id: number | null;
  detail: Record<string, unknown>;
  ip: string | null;
}

export interface KpiValue {
  value: number | null;
  delta?: number | null;
  prev?: number | null;
  count?: number;
}

export interface HomeDeal {
  id: number;
  name: string;
  company: string | null;
  status: Status;
  amount: number | null;
  closer_name: string | null;
  next_meeting: string | null;
  last_contacted: string | null;
  at_risk: boolean;
  reasons: string[];
}

export interface HomeSnapshot {
  user: { id: number; full_name: string; role: Role; email: string };
  scope: "team" | "me";
  period: { from: string; to: string; month_end: string; days_left: number };
  performance: {
    closed_won: number;
    net_revenue: number;
    quota: number | null;
    quota_attainment: number | null;
    most_likely: number;
    best_case: number;
    commit: number;
    on_track: boolean | null;
    gap_to_quota: number | null;
  };
  kpis: Record<
    | "closed_won"
    | "cash_collected"
    | "deals_won"
    | "win_rate"
    | "calls_taken"
    | "avg_deal_size"
    | "meetings_booked"
    | "show_rate"
    | "speed_to_lead"
    | "conversation_to_booked"
    | "commission"
    | "open_pipeline"
    | "at_risk",
    KpiValue
  >;
  pipeline: { status: Status; label: string; count: number; amount: number }[];
  key_deals: HomeDeal[];
  recent_activity: { id: number; lead_id: number; lead_name: string | null; kind: string; body: string; user_name: string | null; created_at: string }[];
  leaderboard: {
    closers: { user_id: number; name: string; revenue: number; deals: number; win_rate: number | null }[];
    setters: { user_id: number; name: string; booked: number; show_rate: number | null }[];
  } | null;
}
