import { randomUUID } from "node:crypto";
import { getSupabase } from "@/lib/supabase";
import { fredRequest } from "@/lib/fred";
import { MACRO_CATALOG } from "./catalog";
import type { Observation } from "./types";
export function parseObservations(body: unknown): Observation[] {
  const rows = (
    body as { observations?: Array<{ date: unknown; value: unknown }> }
  )?.observations;
  if (!Array.isArray(rows)) throw Error("Invalid FRED observation payload");
  const map = new Map<string, number | null>();
  for (const row of rows) {
    if (
      typeof row.date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(row.date) ||
      !Number.isFinite(Date.parse(row.date)) ||
      new Date(row.date).toISOString().slice(0, 10) !== row.date ||
      row.date > new Date().toISOString().slice(0, 10) ||
      typeof row.value !== "string"
    )
      continue;
    if (row.value === ".") map.set(row.date, null);
    else if (row.value.trim() && Number.isFinite(Number(row.value)))
      map.set(row.date, Number(row.value));
  }
  return [...map]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));
}
export async function syncMacro() {
  const db = getSupabase();
  if (!db) throw Error("Supabase is not configured");
  if (!process.env.FRED_API_KEY) throw Error("FRED_API_KEY is not configured");
  const runId = randomUUID();
  const { error: runError } = await db
    .schema("risk_dashboard")
    .from("fred_sync_runs")
    .insert({ id: runId });
  if (runError) throw Error("Sync storage is unavailable");
  const results: Array<{ id: string; state: string; count?: number }> = [];
  for (let i = 0; i < MACRO_CATALOG.length; i += 3) {
    await Promise.all(
      MACRO_CATALOG.slice(i, i + 3).map(async (config) => {
        if (
          config.restricted &&
          process.env.FRED_RESTRICTED_HISTORY_ENABLED !== "true"
        ) {
          results.push({ id: config.id, state: "licensing_gate" });
          return;
        }
        const now = new Date(),
          token = randomUUID();
        const { error: insertError } = await db
          .schema("risk_dashboard")
          .from("fred_series")
          .upsert(
            { id: config.id },
            { onConflict: "id", ignoreDuplicates: true },
          );
        if (insertError) {
          results.push({ id: config.id, state: "storage_error" });
          return;
        }
        const { data: state } = await db
          .schema("risk_dashboard")
          .from("fred_series")
          .select("*")
          .eq("id", config.id)
          .single();
        if (
          state?.next_check_at &&
          Date.parse(state.next_check_at) > now.getTime()
        ) {
          results.push({ id: config.id, state: "not_due" });
          return;
        }
        const { data: leased, error: leaseError } = await db
          .schema("risk_dashboard")
          .from("fred_series")
          .update({
            lease_token: token,
            lease_until: new Date(now.getTime() + 180000).toISOString(),
          })
          .eq("id", config.id)
          .or(`lease_until.is.null,lease_until.lt.${now.toISOString()}`)
          .select("id");
        if (leaseError || !leased?.length) {
          results.push({ id: config.id, state: "busy" });
          return;
        }
        try {
          const full =
            !state?.last_success_at ||
            !state?.observation_count ||
            (now.getUTCDate() === 1 &&
              String(
                state?.metadata?.lastFullRefreshISO ??
                  state?.metadata?.backfillCheckedAt ??
                  "",
              ).slice(0, 7) !== now.toISOString().slice(0, 7));
          // Refresh trailing 2 years (all history monthly) to capture revisions. Full backfill monthly.
          const years = full
            ? config.historyYears
            : config.frequency === "monthly"
              ? config.historyYears
              : 2;
          const start = new Date(now);
          start.setUTCFullYear(start.getUTCFullYear() - years);
          let providerMetadata = state?.metadata?.providerMetadata;
          if (full || !state?.metadata?.apiMetadataVerifiedAt) {
            const raw = (await fredRequest("series", {
              series_id: config.id,
            })) as {
              seriess?: Array<{
                id: string;
                units: string;
                frequency_short: string;
                observation_start: string;
                observation_end: string;
                last_updated: string;
              }>;
            };
            const meta = raw.seriess?.[0];
            const expected =
              config.frequency === "daily"
                ? "D"
                : config.frequency === "weekly"
                  ? "W"
                  : "M";
            if (
              !meta ||
              meta.id !== config.id ||
              meta.units !== config.sourceUnits ||
              meta.frequency_short !== expected
            )
              throw Error(
                "FRED units/frequency changed; review series metadata",
              );
            providerMetadata = meta;
          }
          const body = await fredRequest("series/observations", {
            series_id: config.id,
            observation_start: start.toISOString().slice(0, 10),
            sort_order: "asc",
            limit: "100000",
          });
          const observations = parseObservations(body);
          if (!observations.some((o) => o.value !== null))
            throw Error("No valid observations returned");
          for (let j = 0; j < observations.length; j += 500) {
            const { error } = await db
              .schema("risk_dashboard")
              .from("fred_observations")
              .upsert(
                observations.slice(j, j + 500).map((p) => ({
                  series_id: config.id,
                  observation_date: p.date,
                  value: p.value,
                  fetched_at: now.toISOString(),
                })),
                { onConflict: "series_id,observation_date" },
              );
            if (error) throw Error("Observation persistence failed");
          }
          const { count, error: countError } = await db
            .schema("risk_dashboard")
            .from("fred_observations")
            .select("*", { count: "exact", head: true })
            .eq("series_id", config.id);
          if (countError) throw Error("Observation count unavailable");
          const hours =
            config.frequency === "daily"
              ? 6
              : config.frequency === "weekly"
                ? 12
                : 24;
          const { error: statusError } = await db
            .schema("risk_dashboard")
            .from("fred_series")
            .update({
              metadata: {
                ...state?.metadata,
                ...config,
                providerMetadata,
                apiMetadataVerifiedAt: now.toISOString(),
                lastFullRefreshISO: full
                  ? now.toISOString()
                  : (state?.metadata?.lastFullRefreshISO ??
                    state?.metadata?.backfillCheckedAt ??
                    null),
                lastRefreshMode: full
                  ? "backfill"
                  : "incremental_revision_window",
              },
              last_checked_at: now.toISOString(),
              last_success_at: now.toISOString(),
              next_check_at: new Date(
                now.getTime() + hours * 3600000,
              ).toISOString(),
              error: null,
              observation_count: count ?? 0,
            })
            .eq("id", config.id)
            .eq("lease_token", token);
          if (statusError) throw Error("Status persistence failed");
          results.push({
            id: config.id,
            state: "ok",
            count: observations.length,
          });
        } catch {
          await db
            .schema("risk_dashboard")
            .from("fred_series")
            .update({
              last_checked_at: now.toISOString(),
              error:
                "Provider or persistence failed; existing observations retained",
              next_check_at: new Date(now.getTime() + 3600000).toISOString(),
            })
            .eq("id", config.id)
            .eq("lease_token", token);
          console.warn(
            `[fred-sync] ${config.id}: failed; retained last good data`,
          );
          results.push({ id: config.id, state: "failed" });
        } finally {
          await db
            .schema("risk_dashboard")
            .from("fred_series")
            .update({ lease_token: null, lease_until: null })
            .eq("id", config.id)
            .eq("lease_token", token);
        }
      }),
    );
  }
  const result = {
    runId,
    ok: !results.some((r) => ["failed", "storage_error"].includes(r.state)),
    results,
  };
  await db
    .schema("risk_dashboard")
    .from("fred_sync_runs")
    .update({ finished_at: new Date().toISOString(), result })
    .eq("id", runId);
  return result;
}
