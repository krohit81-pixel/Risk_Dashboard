import { unstable_cache } from "next/cache";
import { supabaseAvailable } from "@/lib/supabase";
import { MACRO_CATALOG } from "./catalog";
import {
  align,
  delta,
  summarize,
  DEFAULT_THRESHOLDS,
  type Thresholds,
} from "./analytics";
import { loadSeries } from "./store";
export function configuredThresholds(): Thresholds {
  try {
    const raw = JSON.parse(process.env.FRED_STRESS_THRESHOLDS ?? "{}"),
      next = { ...DEFAULT_THRESHOLDS };
    for (const key of Object.keys(next) as (keyof Thresholds)[]) {
      if (raw[key] !== undefined) {
        if (
          typeof raw[key] !== "number" ||
          !Number.isFinite(raw[key]) ||
          raw[key] <= 0 ||
          raw[key] > 1000
        )
          throw Error();
        next[key] = raw[key];
      }
    }
    if (!(
      next.watchPercentile < next.elevatedPercentile &&
      next.elevatedPercentile < next.stressedPercentile &&
      next.stressedPercentile < 100 &&
      next.watchZ < next.elevatedZ &&
      next.elevatedZ < next.stressedZ
    ))
      throw Error();
    return next;
  } catch {
    console.warn("[fred] invalid thresholds; using documented defaults");
    return DEFAULT_THRESHOLDS;
  }
}
export const getMacroOverview = unstable_cache(
  async () => {
    const thresholds = configuredThresholds(),
      rows = [];
    const histories: Record<string, import("./types").Observation[]> = {};
    for (let i = 0; i < MACRO_CATALOG.length; i += 4)
      rows.push(
        ...(await Promise.all(
          MACRO_CATALOG.slice(i, i + 4).map(async (config) => {
            if (
              config.restricted &&
              process.env.FRED_RESTRICTED_HISTORY_ENABLED !== "true"
            )
              return summarize(
                { config, state: null, observations: [] },
                thresholds,
              );
            const stored = await loadSeries(config.id);
            histories[config.id] = stored.observations;
            return summarize(stored, thresholds);
          }),
        )),
      );
    const pairs = align(histories.SOFR ?? [], histories.EFFR ?? []),
      latest = pairs.at(-1);
    const gap = latest
      ? delta(
          MACRO_CATALOG.find((c) => c.id === "SOFR")!,
          latest.a,
          latest.b,
        )
      : null;
    const funding =
      gap === null
        ? null
        : {
            date: latest!.date,
            stale: Date.now() - Date.parse(latest!.date) > 7 * 86400000,
            value: gap,
            unit: "bp",
            state:
              Math.abs(gap) >= thresholds.fundingGapBp * 5
                ? "Stressed"
                : Math.abs(gap) >= thresholds.fundingGapBp * 2
                  ? "Elevated"
                  : Math.abs(gap) >= thresholds.fundingGapBp
                    ? "Watch"
                    : "Normal",
            reason: `SOFR minus EFFR on the same observation date. Absolute gap thresholds: ${thresholds.fundingGapBp} / ${thresholds.fundingGapBp * 2} / ${thresholds.fundingGapBp * 5} bp. A gap reflects rate/market differences as well as possible funding pressure; it is not proof of a funding crisis.`,
          };
    return {
      funding,
      generatedISO: new Date().toISOString(),
      rows,
      thresholds,
      storage: supabaseAvailable(),
      restrictions: process.env.FRED_RESTRICTED_HISTORY_ENABLED === "true",
      keyConfigured: !!process.env.FRED_API_KEY,
    };
  },
  ["fred-macro-overview-v1"],
  { revalidate: 900 },
);
export async function macroEditorialContext() {
  try {
    const overview = await getMacroOverview();
    return JSON.stringify({
      source: "FRED published observations (not live market prices)",
      asOf: overview.generatedISO,
      facts: overview.rows
        .filter((r) => r.latest && !r.stale)
        .map((r) => ({
          series: r.config.id,
          label: r.config.name,
          value: r.latest!.value,
          unit: r.config.unit,
          observationDate: r.latest!.date,
          weekChange: r.changes.W,
          flag: r.signal.state,
          reasons: r.signal.reasons,
        })),
      instructions:
        "Use observations only as dated facts. State potential drivers as hypotheses unless supported by supplied news. Correlations and thresholds are screening tools, not causal evidence or portfolio exposure.",
    });
  } catch {
    return "Stored FRED context unavailable; do not invent macro observations.";
  }
}
