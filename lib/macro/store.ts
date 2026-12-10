import { getSupabase } from "@/lib/supabase";
import { MACRO_CATALOG } from "./catalog";
import type { Observation, StoredSeries, SeriesHistory } from "./types";
export async function loadSeries(id: string): Promise<SeriesHistory> {
  const config = MACRO_CATALOG.find((s) => s.id === id);
  if (!config) throw Error("Unknown series");
  const db = getSupabase();
  if (!db) return { config, state: null, observations: [] };
  const { data: state, error } = await db
    .schema("risk_dashboard")
    .from("fred_series")
    .select(
      "id,metadata,last_success_at,last_checked_at,next_check_at,observation_count,error",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) throw Error("Historical storage unavailable");
  // Supabase caps a page at 1000 rows. Explicit pagination prevents silently truncated decades.
  const observations: Observation[] = [];
  for (let offset = 0; offset < 7000; offset += 1000) {
    const { data, error } = await db
      .schema("risk_dashboard")
      .from("fred_observations")
      .select("observation_date,value")
      .eq("series_id", id)
      .order("observation_date", { ascending: true })
      .range(offset, offset + 999);
    if (error) throw Error("History read failed");
    const rows = data ?? [];
    observations.push(
      ...rows.map((r) => ({
        date: r.observation_date as string,
        value: r.value === null ? null : Number(r.value),
      })),
    );
    if (rows.length < 1000) break;
  }
  return { config, state: state as StoredSeries | null, observations };
}
export async function loadSummaries() {
  const db = getSupabase();
  if (!db) return [];
  const { data, error } = await db
    .schema("risk_dashboard")
    .from("fred_series")
    .select(
      "id,metadata,last_success_at,last_checked_at,next_check_at,observation_count,error",
    );
  if (error) throw Error("History status unavailable");
  return data as StoredSeries[];
}

/** Reuse persisted published observations in the existing compact rates panel. */
export async function storedMarketRow(id: string) {
  const db = getSupabase();
  if (!db) return null;
  const { data, error } = await db
    .schema("risk_dashboard")
    .from("fred_observations")
    .select("observation_date,value")
    .eq("series_id", id)
    .not("value", "is", null)
    .order("observation_date", { ascending: false })
    .limit(30);
  if (error || !data || data.length < 2) return null;
  return {
    observations: data.map((p) => ({
      date: p.observation_date,
      value: String(p.value),
    })),
  };
}
