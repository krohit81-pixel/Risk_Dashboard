import type { MacroSeries } from "./catalog";
export interface Observation {
  date: string;
  value: number | null;
}
export interface StoredSeries {
  id: string;
  metadata: Record<string, unknown>;
  last_success_at: string | null;
  last_checked_at: string | null;
  next_check_at: string | null;
  observation_count: number;
  error: string | null;
}
export interface SeriesHistory {
  config: MacroSeries;
  state: StoredSeries | null;
  observations: Observation[];
}
export type RiskState =
  "Normal" | "Watch" | "Elevated" | "Stressed" | "Unavailable";
export interface Signal {
  state: RiskState;
  reasons: string[];
  percentile: number | null;
  z: number | null;
  sample: number;
  windowStart: string | null;
}
export interface MacroRow {
  config: MacroSeries;
  latest: Observation | null;
  changes: Record<string, { value: number; from: string; to: string } | null>;
  high52: number | null;
  low52: number | null;
  signal: Signal;
  stale: boolean;
  freshness: string;
  historyCount: number;
  firstDate: string | null;
  lastChecked: string | null;
  error: string | null;
}
export interface MacroPayload {
  thresholds?: import("./analytics").Thresholds;
  funding?: {
    date: string;
    stale?: boolean;
    value: number;
    unit: string;
    state: Exclude<RiskState, "Unavailable">;
    reason: string;
  } | null;
  generatedISO: string;
  rows: MacroRow[];
  storage: boolean;
  restrictions: boolean;
  keyConfigured: boolean;
}
