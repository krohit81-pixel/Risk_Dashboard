import type { MacroSeries } from "./catalog";
import type { Observation, SeriesHistory, Signal, MacroRow } from "./types";
export const DEFAULT_THRESHOLDS = {
  watchPercentile: 80,
  elevatedPercentile: 95,
  stressedPercentile: 99,
  watchZ: 1,
  elevatedZ: 2,
  stressedZ: 3,
  yieldMoveBp: 20,
  spreadMoveBp: 20,
  fundingGapBp: 10,
  curveParallelBp: 5,
};
export type Thresholds = typeof DEFAULT_THRESHOLDS;
export const valid = (points: Observation[]) =>
  points
    .filter(
      (p): p is Observation & { value: number } =>
        p.value !== null && Number.isFinite(p.value),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
export function atOrBefore(
  points: Observation[],
  date: string,
  maxLagDays = 10,
) {
  const p = valid(points)
    .filter((p) => p.date <= date)
    .at(-1);
  return p && Date.parse(date) - Date.parse(p.date) <= maxLagDays * 86400000
    ? p
    : null;
}
const iso = (date: number) => new Date(date).toISOString().slice(0, 10);
function monthBefore(date: number) {
  const d = new Date(date),
    day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - 1);
  const max = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
  ).getUTCDate();
  d.setUTCDate(Math.min(day, max));
  return iso(d.getTime());
}
export function delta(config: MacroSeries, a: number, b: number) {
  return config.change === "bp"
    ? Number(((a - b) * 100).toFixed(8))
    : config.change === "return"
      ? b === 0
        ? null
        : (a / b - 1) * 100
      : a - b;
}
export function signal(
  config: MacroSeries,
  points: Observation[],
  thresholds: Thresholds = DEFAULT_THRESHOLDS,
): Signal {
  const all = valid(points),
    latest = all.at(-1);
  const min =
    config.frequency === "daily" ? 60 : config.frequency === "weekly" ? 26 : 12;
  const size =
    config.frequency === "daily"
      ? 252
      : config.frequency === "weekly"
        ? 104
        : 60;
  const history = all.slice(-size - 1, -1),
    values = history.map((p) => p.value),
    n = values.length;
  if (!latest || n < min)
    return {
      state: "Unavailable",
      reasons: [
        `Need ${min} prior ${config.frequency} observations for statistical signals; have ${n}.`,
      ],
      percentile: null,
      z: null,
      sample: n,
      windowStart: history[0]?.date ?? null,
    };
  const mean = values.reduce((a, b) => a + b, 0) / n,
    sd = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / n);
  const percentile =
      (100 *
        (values.filter((v) => v < latest.value).length +
          values.filter((v) => v === latest.value).length / 2)) /
      n,
    z = sd > 0 ? (latest.value - mean) / sd : null;
  let level = 0;
  const reasons: string[] = [];
  if (config.direction !== "context") {
    const p = config.direction === "high" ? percentile : 100 - percentile;
    const orientedZ =
      z === null ? null : z * (config.direction === "high" ? 1 : -1);
    level = Math.max(
      p >= thresholds.stressedPercentile
        ? 3
        : p >= thresholds.elevatedPercentile
          ? 2
          : p >= thresholds.watchPercentile
            ? 1
            : 0,
      orientedZ !== null
        ? orientedZ >= thresholds.stressedZ
          ? 3
          : orientedZ >= thresholds.elevatedZ
            ? 2
            : orientedZ >= thresholds.watchZ
              ? 1
              : 0
        : 0,
    );
    reasons.push(
      `${config.direction === "high" ? "High" : "Low"} values are the stress direction; level percentile ${percentile.toFixed(1)}; Z ${z === null ? "undefined (zero variance)" : z.toFixed(2)} versus ${n} prior observations.`,
    );
  } else
    reasons.push(
      "Level is context-dependent; percentile and Z-score alone do not imply stress.",
    );
  const prior = all.at(-2);
  const change = prior ? delta(config, latest.value, prior.value) : null;
  if (
    config.group === "Rates" &&
    change !== null &&
    Math.abs(change) >= thresholds.yieldMoveBp
  ) {
    level = Math.max(level, 2);
    reasons.push(
      `Unusual yield move: ${change.toFixed(1)} bp versus prior observation (threshold ±${thresholds.yieldMoveBp} bp); direction requires position context.`,
    );
  }
  if (
    config.group === "Credit" &&
    change !== null &&
    change >= thresholds.spreadMoveBp
  ) {
    level = Math.max(level, 2);
    reasons.push(
      `Spread widened ${change.toFixed(1)} bp (threshold ${thresholds.spreadMoveBp} bp).`,
    );
  }
  if (config.group === "Curve" && latest.value < 0) {
    level = Math.max(level, 1);
    reasons.push(
      "Curve inverted; inversion is a growth warning, not proof of an imminent market loss.",
    );
  }
  if (["NFCI", "STLFSI4"].includes(config.id))
    reasons.push(
      latest.value > 0
        ? "Above zero: tighter/more stressed than the index’s long-run norm."
        : "Below zero: below the index’s long-run stress norm.",
    );
  return {
    state: (["Normal", "Watch", "Elevated", "Stressed"] as const)[level],
    reasons,
    percentile,
    z,
    sample: n,
    windowStart: history[0]?.date ?? null,
  };
}
export function summarize(
  h: SeriesHistory,
  thresholds: Thresholds = DEFAULT_THRESHOLDS,
  now = Date.now(),
): MacroRow {
  const points = valid(h.observations),
    latest = points.at(-1) ?? null,
    lag =
      h.config.frequency === "daily"
        ? 10
        : h.config.frequency === "weekly"
          ? 21
          : 62;
  const changes: MacroRow["changes"] = {};
  if (latest) {
    const day = Date.parse(latest.date);
    for (const [label, target] of Object.entries({
      D: iso(day - 86400000),
      W: iso(day - 7 * 86400000),
      M: monthBefore(day),
      YTD: `${latest.date.slice(0, 4)}-01-01`,
    })) {
      // YTD uses the final available observation strictly before January 1.
      const reference =
        label === "D"
          ? h.config.frequency === "daily" &&
            points.at(-2) &&
            day - Date.parse(points.at(-2)!.date) <= lag * 86400000
            ? points.at(-2)
            : null
          : label === "W" && h.config.frequency === "monthly"
            ? null
            : label === "YTD"
              ? atOrBefore(points, iso(Date.parse(target) - 86400000), lag)
              : atOrBefore(points, target, lag);
      const movement =
        reference && reference.date !== latest.date
          ? delta(h.config, latest.value, reference.value)
          : null;
      changes[label] =
        movement !== null && reference
          ? { value: movement, from: reference.date, to: latest.date }
          : null;
    }
  }
  const year = latest
    ? points.filter(
        (p) => Date.parse(p.date) >= Date.parse(latest.date) - 365 * 86400000,
      )
    : [];
  const referenceAge = latest
    ? (now - Date.parse(latest.date)) / 86400000
    : Infinity;
  const stale =
    referenceAge >
    (h.config.frequency === "daily"
      ? 7
      : h.config.frequency === "weekly"
        ? 21
        : 75);
  return {
    config: h.config,
    latest,
    changes,
    high52: year.length ? Math.max(...year.map((p) => p.value)) : null,
    low52: year.length ? Math.min(...year.map((p) => p.value)) : null,
    signal: signal(h.config, points, thresholds),
    stale,
    freshness: !latest
      ? "No stored observations"
      : stale
        ? "Observation older than the frequency allowance"
        : `${h.config.frequency} published observation; reference date is not publication time`,
    historyCount: points.length,
    firstDate: points[0]?.date ?? null,
    lastChecked: h.state?.last_checked_at ?? null,
    error: h.state?.error ?? null,
  };
}
export function align(a: Observation[], b: Observation[]) {
  const right = new Map(valid(b).map((p) => [p.date, p.value]));
  return valid(a).flatMap((p) =>
    right.has(p.date)
      ? [{ date: p.date, a: p.value, b: right.get(p.date)! }]
      : [],
  );
}
export function correlation(values: { a: number; b: number }[]) {
  if (values.length < 3) return null;
  const ma = values.reduce((s, p) => s + p.a, 0) / values.length,
    mb = values.reduce((s, p) => s + p.b, 0) / values.length;
  let numerator = 0,
    da = 0,
    db = 0;
  for (const p of values) {
    const x = p.a - ma,
      y = p.b - mb;
    numerator += x * y;
    da += x * x;
    db += y * y;
  }
  return da > 0 && db > 0 ? numerator / Math.sqrt(da * db) : null;
}
export function pairedChanges(
  a: Observation[],
  b: Observation[],
  ca: MacroSeries,
  cb: MacroSeries,
  window = 60,
) {
  const joined = align(a, b);
  return joined
    .slice(1)
    .map((p, i) => ({
      date: p.date,
      a: delta(ca, p.a, joined[i].a),
      b: delta(cb, p.b, joined[i].b),
    }))
    .filter(
      (p): p is { date: string; a: number; b: number } =>
        p.a !== null && p.b !== null,
    )
    .slice(-window);
}
export function curve(
  histories: Record<string, Observation[]>,
  comparisonDate: string,
  thresholds: Thresholds = DEFAULT_THRESHOLDS,
) {
  const ids = ["DGS2", "DGS5", "DGS10", "DGS30"];
  const maps = Object.fromEntries(
    ids.map((id) => [
      id,
      new Map(valid(histories[id] ?? []).map((p) => [p.date, p.value])),
    ]),
  );
  const common = [...maps.DGS2.keys()].filter((d) =>
    ids.every((id) => maps[id].has(d)),
  );
  const latestDate = common.at(-1),
    priorDate = common
      .filter((d) => d <= comparisonDate && d !== latestDate)
      .at(-1);
  if (
    !latestDate ||
    !priorDate ||
    Date.parse(comparisonDate) - Date.parse(priorDate) > 10 * 86400000
  )
    return {
      latestDate: latestDate ?? null,
      priorDate: null,
      points: [],
      classification: "Comparison unavailable",
      notes: [
        "Requires complete observed 2Y/5Y/10Y/30Y curves on both dates, within 10 calendar days of target.",
      ],
    };
  const points = ids.map((id, i) => ({
    tenor: [2, 5, 10, 30][i],
    latest: maps[id].get(latestDate)!,
    prior: maps[id].get(priorDate)!,
  }));
  const moves = points.map((p) =>
      Number(((p.latest - p.prior) * 100).toFixed(8)),
    ),
    slope = points[2].latest - points[0].latest,
    priorSlope = points[2].prior - points[0].prior,
    slopeMove = Number(((slope - priorSlope) * 100).toFixed(8));
  const parallel =
    Math.max(...moves) - Math.min(...moves) <= thresholds.curveParallelBp;
  const unchanged = moves.every((v) => Math.abs(v) < 0.01);
  const direction = moves.every((v) => v < 0)
    ? "Bull"
    : moves.every((v) => v > 0)
      ? "Bear"
      : "Mixed";
  return {
    latestDate,
    priorDate,
    points,
    classification: unchanged
      ? "Unchanged curve"
      : parallel
        ? `Approximately parallel ${moves.reduce((a, b) => a + b, 0) < 0 ? "down" : "up"} shift`
        : Math.abs(slopeMove) < thresholds.curveParallelBp
          ? "Limited 2s10s slope change"
          : `${direction} ${slopeMove > 0 ? "steepening" : "flattening"}`,
    notes: [
      `2s10s ${(slope * 100).toFixed(1)} bp; slope change ${slopeMove.toFixed(1)} bp.`,
      priorSlope < 0 && slope >= 0
        ? "Normalised from inversion."
        : slope < 0
          ? "2s10s remains inverted."
          : "2s10s is positive.",
      ...points.map((p, i) => `${p.tenor}Y move ${moves[i].toFixed(1)} bp.`),
    ],
  };
}

export function alignWeekly(a: Observation[], b: Observation[]) {
  const group = (points: Observation[]) => {
    const map = new Map<string, { date: string; value: number }>();
    for (const p of valid(points)) {
      const d = new Date(p.date);
      const weekday = (d.getUTCDay() + 6) % 7;
      d.setUTCDate(d.getUTCDate() - weekday);
      map.set(d.toISOString().slice(0, 10), p);
    }
    return map;
  };
  const left = group(a),
    right = group(b);
  return [...left].flatMap(([week, p]) => {
    const q = right.get(week);
    return q
      ? [
          {
            date: p.date > q.date ? p.date : q.date,
            a: p.value,
            b: q.value,
            aDate: p.date,
            bDate: q.date,
          },
        ]
      : [];
  });
}

export function curveReference(date: string, period: string) {
  const d = new Date(date),
    day = d.getUTCDate();
  if (period === "1M" || period === "1Y") {
    d.setUTCDate(1);
    if (period === "1M") d.setUTCMonth(d.getUTCMonth() - 1);
    else d.setUTCFullYear(d.getUTCFullYear() - 1);
    const max = new Date(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
    ).getUTCDate();
    d.setUTCDate(Math.min(day, max));
  } else d.setUTCDate(d.getUTCDate() - (period === "1D" ? 1 : 7));
  return d.toISOString().slice(0, 10);
}
