"use client";
import { useEffect, useState } from "react";
import { explainMacro, INDICATOR_NOTES } from "@/lib/macro/explanations";
import { MACRO_CATALOG } from "@/lib/macro/catalog";
import {
  DEFAULT_THRESHOLDS,
  align,
  alignWeekly,
  correlation,
  curve,
  curveReference,
  delta,
  valid,
} from "@/lib/macro/analytics";
import type {
  MacroPayload,
  MacroRow,
  Observation,
  SeriesHistory,
} from "@/lib/macro/types";
import { MacroChart, type MacroChartPoint } from "./MacroChart";
const colors = {
  Normal: "text-calm border-calm/30",
  Watch: "text-elevated border-elevated/30",
  Elevated: "text-elevated border-elevated/50",
  Stressed: "text-stress border-stress/40",
  Unavailable: "text-fg-muted border-line",
};
const number = (n: number | null | undefined) =>
  n === null || n === undefined
    ? "—"
    : n.toLocaleString(undefined, { maximumFractionDigits: 3 });
const changeUnit = (r: MacroRow) =>
  r.config.change === "bp"
    ? "bp"
    : r.config.change === "return"
      ? "%"
      : r.config.change === "points"
        ? "points"
        : r.config.unit;
function RowDetail({ row }: { row: MacroRow }) {
  return (
    <details className="rounded-lg border border-line bg-ink-850 p-3">
      <summary className="min-h-[44px] cursor-pointer text-xs text-fg">
        <span className="font-medium">{row.config.name}</span>
        <span
          className={`ml-2 inline-block rounded border px-1.5 py-0.5 text-[10px] ${colors[row.signal.state]}`}
        >
          {row.signal.state}
        </span>
        <span className="mt-1 block tnum">
          {number(row.latest?.value)} {row.config.unit} ·{" "}
          {row.latest?.date ?? "unavailable"}
          {row.stale && row.latest ? " · stale" : ""}
        </span>
      </summary>
      <p className="mt-2 text-xs leading-relaxed text-fg-muted">
        {INDICATOR_NOTES[row.config.id]}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-fg-muted">
        {["D", "W", "M", "YTD"].map((p) => (
          <div key={p}>
            <strong>{p} movement</strong>
            <p>
              {number(row.changes[p]?.value)} {changeUnit(row)}
            </p>
            <p className="text-[10px]">
              {row.changes[p]
                ? `${row.changes[p]!.from} → ${row.changes[p]!.to}`
                : "No distinct reference observation"}
            </p>
          </div>
        ))}
        <div>
          52-week low / high
          <p>
            {number(row.low52)} / {number(row.high52)}
          </p>
        </div>
        <div>
          Prior-window percentile / Z
          <p>
            {number(row.signal.percentile)} / {number(row.signal.z)}
          </p>
        </div>
      </div>
      <ul className="mt-3 space-y-1 text-xs leading-relaxed text-fg-muted">
        {row.signal.reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <p className="mt-2 text-[10px] text-fg-muted">
        {row.freshness}. {row.historyCount} valid observations since{" "}
        {row.firstDate ?? "—"}. Stats: {row.signal.sample} prior observations
        since {row.signal.windowStart ?? "—"}. Last provider check:{" "}
        {row.lastChecked ?? "not yet synced"}.
      </p>
      {row.error ? (
        <p className="mt-2 text-xs text-elevated">{row.error}</p>
      ) : null}
      <a
        href={row.config.sourceUrl}
        target="_blank"
        rel="noreferrer"
        className="mt-2 inline-block min-h-[44px] py-3 text-xs text-steel"
      >
        FRED source, frequency & licence ↗
      </a>
    </details>
  );
}
async function history(
  id: string,
  signal: AbortSignal,
): Promise<SeriesHistory> {
  const response = await fetch(`/api/markets/macro/history?id=${id}`, {
    signal,
    cache: "no-store",
  });
  if (!response.ok)
    throw Error(
      response.status === 403
        ? "Source history requires licence/access review."
        : "Stored history is unavailable.",
    );
  return response.json();
}
const pairs = [
  ["VIXCLS", "BAMLH0A0HYM2", "VIX / high-yield OAS"],
  ["DGS10", "SP500", "Treasury yield / S&P 500"],
  ["BAMLC0A0CM", "BAMLH0A0HYM2", "IG / HY spreads"],
  ["SOFR", "EFFR", "SOFR / effective Fed Funds"],
  ["DTWEXBGS", "SP500", "USD / S&P 500"],
  ["WALCL", "NFCI", "Fed balance sheet / financial conditions"],
  ["DGS10", "T10YIE", "Nominal yield / breakeven inflation"],
  ["VIXCLS", "DGS10", "VIX / Treasury yield"],
  ["DTWEXBGS", "NFCI", "USD / financial conditions"],
];
function Comparison({ refreshKey = 0 }: { refreshKey?: number }) {
  const [pair, setPair] = useState(3),
    [period, setPeriod] = useState("1Y"),
    [mode, setMode] = useState("z"),
    [data, setData] = useState<SeriesHistory[] | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    setData(null);
    setError("");
    Promise.all([
      history(pairs[pair][0], c.signal),
      history(pairs[pair][1], c.signal),
    ])
      .then(setData)
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      });
    return () => c.abort();
  }, [pair, refreshKey]);
  const [a, b] = data ?? [];
  const latest = Math.max(
    ...(a ? valid(a.observations).map((p) => Date.parse(p.date)) : []),
    ...(b ? valid(b.observations).map((p) => Date.parse(p.date)) : []),
  );
  const days =
    period === "3M"
      ? 92
      : period === "1Y"
        ? 365
        : period === "3Y"
          ? 1096
          : 3653;
  const since = Number.isFinite(latest)
    ? new Date(latest - days * 86400000).toISOString().slice(0, 10)
    : "9999";
  const weekly =
    a?.config.frequency === "weekly" || b?.config.frequency === "weekly";
  const joined =
    a && b
      ? (weekly
          ? alignWeekly(a.observations, b.observations)
          : align(a.observations, b.observations)
        ).filter((p) => p.date >= since)
      : [];
  const stats = (key: "a" | "b") => {
    const n = joined.length,
      mean = n ? joined.reduce((s, p) => s + p[key], 0) / n : 0,
      sd = n
        ? Math.sqrt(joined.reduce((s, p) => s + (p[key] - mean) ** 2, 0) / n)
        : 0;
    return { mean, sd };
  };
  const sa = stats("a"),
    sb = stats("b");
  const chart: MacroChartPoint[] = joined.map((p) => ({
    ...p,
    a: mode === "z" ? (sa.sd ? (p.a - sa.mean) / sa.sd : null) : p.a,
    b: mode === "z" ? (sb.sd ? (p.b - sb.mean) / sb.sd : null) : p.b,
  }));
  const movements = joined
    .slice(1)
    .map((p, i) => ({
      a: a ? delta(a.config, p.a, joined[i].a) : null,
      b: b ? delta(b.config, p.b, joined[i].b) : null,
    }))
    .filter((p): p is { a: number; b: number } => p.a !== null && p.b !== null)
    .slice(-60);
  const corr = movements.length >= 20 ? correlation(movements) : null;
  const rolling: MacroChartPoint[] = joined.slice(1).map((p, i) => {
    const window = joined.slice(Math.max(0, i - 59), i + 2),
      changes = window
        .slice(1)
        .map((q, j) => ({
          a: a ? delta(a.config, q.a, window[j].a) : null,
          b: b ? delta(b.config, q.b, window[j].b) : null,
        }))
        .filter(
          (q): q is { a: number; b: number } => q.a !== null && q.b !== null,
        );
    return {
      date: p.date,
      a: changes.length >= 20 ? correlation(changes) : null,
    };
  });
  return (
    <section className="min-w-0 rounded-xl border border-line bg-ink-800 p-4">
      <h3 className="font-semibold text-fg">Cross-asset evidence</h3>
      <div className="mt-3 flex flex-wrap gap-2">
        <select
          aria-label="Cross-asset comparison"
          value={pair}
          onChange={(e) => setPair(Number(e.target.value))}
          className="min-h-[44px] max-w-full rounded border border-line bg-ink-850 px-2 text-xs text-fg"
        >
          {pairs.map((p, i) => (
            <option key={i} value={i}>
              {p[2]}
              {p.some(
                (id) => MACRO_CATALOG.find((c) => c.id === id)?.restricted,
              )
                ? " · licence gated"
                : ""}
            </option>
          ))}
        </select>
        <select
          aria-label="History period"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
          className="min-h-[44px] rounded border border-line bg-ink-850 px-2 text-xs text-fg"
        >
          {["3M", "1Y", "3Y", "10Y"].map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <select
          aria-label="Chart scale"
          value={mode}
          onChange={(e) => setMode(e.target.value)}
          className="min-h-[44px] rounded border border-line bg-ink-850 px-2 text-xs text-fg"
        >
          <option value="z">Normalised (window Z)</option>
          <option value="native">Native units / dual axes</option>
        </select>
      </div>
      {error ? (
        <p role="status" className="mt-3 text-xs text-elevated">
          {error} Existing live-price panels remain available.
        </p>
      ) : !data ? (
        <p className="py-10 text-xs text-fg-muted">Loading stored history…</p>
      ) : (
        <>
          <MacroChart
            data={chart}
            a={a.config.name}
            b={b.config.name}
            unitA={mode === "z" ? "Z" : a.config.unit}
            unitB={mode === "z" ? "Z" : b.config.unit}
            dual={mode === "native"}
          />
          <p className="mt-3 text-xs text-fg-muted">
            Rolling change correlation: {number(corr)} · {movements.length}{" "}
            matched changes (minimum 20, maximum 60).{" "}
            {weekly
              ? "Weekly co-sampling: last actually observed value per calendar week, not daily forward filling."
              : "Exact shared observation dates only."}{" "}
            Correlation does not establish causation.
          </p>
          <details className="mt-2 text-xs text-fg-muted">
            <summary className="min-h-[44px] cursor-pointer py-3">
              Inspect rolling correlation
            </summary>
            <MacroChart data={rolling} a="Rolling correlation" unitA="ρ" />
          </details>
          <p className="mt-2 text-[10px] text-fg-muted">
            Window Z = (level − selected-window mean) / population standard
            deviation; zero variance is undefined. Correlations use changes
            (basis points for rates/spreads, percentage returns for indices),
            not trending levels. Historical overlap: {joined[0]?.date ?? "none"}{" "}
            to {joined.at(-1)?.date ?? "none"}. Provider timestamps and matched
            observation dates differ from publication dates.
          </p>
        </>
      )}
    </section>
  );
}
function YieldCurve({
  refreshKey = 0,
  thresholds = DEFAULT_THRESHOLDS,
}: {
  refreshKey?: number;
  thresholds?: typeof DEFAULT_THRESHOLDS;
}) {
  const [histories, setHistories] = useState<Record<string, Observation[]>>({}),
    [comparison, setComparison] = useState("1W"),
    [error, setError] = useState("");
  useEffect(() => {
    const c = new AbortController();
    Promise.all(
      ["DGS2", "DGS5", "DGS10", "DGS30"].map(
        async (id) => [id, (await history(id, c.signal)).observations] as const,
      ),
    )
      .then((entries) => setHistories(Object.fromEntries(entries)))
      .catch((e) => {
        if (e.name !== "AbortError") setError(e.message);
      });
    return () => c.abort();
  }, [refreshKey]);
  const latest = curve(histories, "9999-12-31").latestDate;
  const target = latest ? curveReference(latest, comparison) : "0000";
  const result = curve(histories, target, thresholds);
  const points = result.points.map((p) => ({
    date: `${p.tenor}Y`,
    a: p.latest,
    b: p.prior,
  }));
  return (
    <section className="min-w-0 rounded-xl border border-line bg-ink-800 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-fg">US Treasury curve</h3>
        <select
          aria-label="Yield curve reference"
          value={comparison}
          onChange={(e) => setComparison(e.target.value)}
          className="min-h-[44px] rounded border border-line bg-ink-850 px-2 text-xs text-fg"
        >
          <option value="1D">Previous business observation</option>
          <option value="1W">One week ago</option>
          <option value="1M">One month ago</option>
          <option value="1Y">One year ago</option>
        </select>
      </div>
      {error ? (
        <p role="status" className="mt-3 text-xs text-elevated">
          {error}
        </p>
      ) : (
        <>
          <MacroChart
            data={points}
            a={`Latest ${result.latestDate ?? "—"}`}
            b={`Prior ${result.priorDate ?? "—"}`}
            unitA="%"
            unitB="%"
          />
          <p className="mt-3 font-medium text-fg">{result.classification}</p>
          <ul className="mt-2 space-y-1 text-xs leading-relaxed text-fg-muted">
            {result.notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </>
      )}
      <details className="mt-2 text-xs text-fg-muted">
        <summary className="min-h-[44px] cursor-pointer py-3">
          How to read the curve
        </summary>
        <p>
          Bull: all shown yields fall. Bear: all rise. Steepening: 10Y minus 2Y
          increases; flattening: it decreases. Mixed directions are labelled
          mixed. Approximately parallel means the largest and smallest tenor
          moves differ by at most {thresholds.curveParallelBp} bp. A move out of
          inversion is normalisation, not proof of improving credit risk. No
          missing tenor is interpolated.
        </p>
      </details>
    </section>
  );
}
export function MacroRiskWorkspace({
  refreshKey = 0,
}: {
  refreshKey?: number;
}) {
  const [data, setData] = useState<MacroPayload | null>(null),
    [error, setError] = useState(""),
    [attempt, setAttempt] = useState(0),
    [group, setGroup] = useState("Conditions");
  useEffect(() => {
    const c = new AbortController();
    setError("");
    fetch("/api/markets/macro", { signal: c.signal, cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(setData)
      .catch((e) => {
        if (e.name !== "AbortError")
          setError("Stored macro analytics could not be loaded.");
      });
    return () => c.abort();
  }, [refreshKey, attempt]);
  const shown = data?.rows.filter((r) => r.config.group === group) ?? [],
    alerts =
      data?.rows
        .filter(
          (r) =>
            ["Watch", "Elevated", "Stressed"].includes(r.signal.state) &&
            !r.stale,
        )
        .sort(
          (a, b) =>
            ["Stressed", "Elevated", "Watch"].indexOf(a.signal.state) -
            ["Stressed", "Elevated", "Watch"].indexOf(b.signal.state),
        )
        .slice(0, 4) ?? [];
  return (
    <section
      className="mb-6 min-w-0 space-y-4"
      aria-label="Macro and funding risk"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[10px] uppercase tracking-widest text-steel">
            FRED / published macro observations
          </p>
          <h2 className="mt-1 text-xl font-semibold text-fg">
            Macro & funding risk
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setAttempt((v) => v + 1)}
          className="min-h-[44px] rounded-lg border border-line px-3 text-xs text-steel"
        >
          Reload stored analytics
        </button>
      </div>
      <p className="text-xs leading-relaxed text-fg-muted">
        Published daily, weekly and monthly data; separate from live market
        prices. Reload reads stored observations and a 15-minute analytics
        cache. It makes no provider or LLM calls. Reference dates are not
        publication timestamps.
      </p>
      {error ? (
        <p role="alert" className="text-xs text-elevated">
          {error}
        </p>
      ) : !data ? (
        <p role="status" className="py-6 text-xs text-fg-muted">
          Loading macro history…
        </p>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {alerts.map((row) => (
              <div
                key={row.config.id}
                className={`rounded-lg border bg-ink-800 p-3 ${colors[row.signal.state]}`}
              >
                <p className="text-xs font-semibold">
                  {row.config.name} · {row.signal.state}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed">
                  Observed {number(row.latest?.value)} {row.config.unit} ·{" "}
                  {row.latest?.date}
                </p>
                <p className="mt-2 text-[11px] leading-relaxed">
                  {row.signal.reasons[0]}
                </p>
              </div>
            ))}
          </div>
          {data.funding ? (
            <div
              className={`rounded-lg border bg-ink-800 p-3 ${data.funding.stale ? colors.Unavailable : colors[data.funding.state]}`}
            >
              <p className="text-xs font-semibold">
                Funding basis ·{" "}
                {data.funding.stale ? "Stale observation" : data.funding.state}
              </p>
              <p className="mt-1 text-xs">
                SOFR − EFFR: {number(data.funding.value)} bp on{" "}
                {data.funding.date}
              </p>
              <p className="mt-2 text-[11px] leading-relaxed">
                {data.funding.reason}
              </p>
            </div>
          ) : null}
          <p className="text-[11px] text-fg-muted">
            {alerts.length
              ? "Screening flags shown above, not a composite score."
              : "No fresh screening flags from the available stored history."}{" "}
            {data.rows.filter((r) => r.stale && r.latest).length} stale series;{" "}
            {data.rows.filter((r) => !r.latest).length} unavailable. Analytics
            generated {new Date(data.generatedISO).toLocaleString()}.
          </p>
          {!data.restrictions ? (
            <p className="rounded-lg border border-line bg-ink-850 p-3 text-[11px] leading-relaxed text-fg-muted">
              ICE IG/HY/CCC and S&P 500 historical ingestion is licence-gated.
              Existing quote panels are unchanged. ICE is limited to three years
              via FRED; SOFR begins in April 2018. Review licence and access
              controls before enabling restricted history.
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-xs text-fg-muted">
              Risk category{" "}
              <select
                aria-label="Macro category"
                value={group}
                onChange={(e) => setGroup(e.target.value)}
                className="ml-1 min-h-[44px] rounded border border-line bg-ink-850 px-2 text-xs text-fg"
              >
                {[...new Set(MACRO_CATALOG.map((s) => s.group))].map((g) => (
                  <option key={g}>{g}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {shown.map((row) => (
              <RowDetail key={row.config.id} row={row} />
            ))}
          </div>
          <div className="grid items-start gap-4 xl:grid-cols-2">
            <YieldCurve
              refreshKey={refreshKey + attempt}
              thresholds={data.thresholds}
            />
            <Comparison refreshKey={refreshKey + attempt} />
          </div>
          <section className="rounded-xl border border-line bg-ink-800 p-4">
            <h3 className="font-semibold text-fg">
              Observed facts & monitoring questions
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-fg-muted">
              Flags compare each indicator with its history. “Stressed” does not
              mean the whole market or bank is in distress.
            </p>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {alerts.map((row) => {
                const explanation = explainMacro(row);
                return (
                  <div key={row.config.id} className="text-xs leading-relaxed">
                    <p className="text-fg">
                      <strong>What changed:</strong> {explanation.observed}
                    </p>
                    <p className="mt-2 text-fg-muted">
                      <strong>Why track it:</strong>{" "}
                      {INDICATOR_NOTES[row.config.id]}
                    </p>
                    <p className="mt-2 text-fg-muted">
                      <strong>What it means:</strong> {explanation.meaning}
                    </p>
                    <details className="mt-1 text-fg-muted">
                      <summary className="min-h-[44px] cursor-pointer py-3 text-steel">
                        Why flagged & what to watch
                      </summary>
                      <p>{explanation.flag}</p>
                      <p className="mt-2">
                        <strong>What to watch:</strong> {explanation.watch}
                      </p>
                    </details>
                  </div>
                );
              })}
            </div>
            <p className="mt-3 text-xs text-fg-muted">
              These notes explain the published readings, not the cause of a
              market move. Check the dates and look for confirmation across
              several indicators.
            </p>
          </section>
          <details className="rounded-xl border border-line bg-ink-800 p-4 text-xs text-fg-muted">
            <summary className="min-h-[44px] cursor-pointer py-2 font-medium text-fg">
              Thresholds, units & methodology
            </summary>
            <p className="mt-2 leading-relaxed">
              Default directional level percentiles: Watch ≥80th, Elevated
              ≥95th, Stressed ≥99th in the stress direction; oriented Z ≥1 / 2 /
              3. Statistics exclude the latest observation from their reference
              sample: up to 252 prior daily, 104 weekly or 60 monthly
              observations, requiring at least 60 / 26 / 12. Context-dependent
              rates, dollar, breakevens and liquidity levels do not get stress
              colours from high/low levels alone. Yield moves of ±20 bp or
              spread widening ≥20 bp trigger Elevated. Curve inversion triggers
              at least Watch. Thresholds are configurable server-side in
              FRED_STRESS_THRESHOLDS. No arbitrary composite is calculated.
            </p>
            <pre className="mt-3 overflow-x-auto rounded bg-ink-850 p-3 text-[10px]">
              {JSON.stringify(data.thresholds ?? DEFAULT_THRESHOLDS, null, 2)}
            </pre>
            <p className="mt-2 leading-relaxed">
              Rate/spread movements are basis points; index movements are
              percentage returns; liquidity movements retain their original USD
              units. CPI and PCE here are price-index levels and percentage
              index changes, not annual inflation rates. Weekly/monthly
              observations do not have a daily move. YTD compares with the
              latest observation before January 1. A reference is used only
              within 10 daily / 21 weekly / 62 monthly calendar days of its
              target; dates are shown. The 52-week range uses available
              observations only, so limited coverage is not a complete-year
              range. Missing values are never filled. FRED histories are latest
              revised values, not point-in-time ALFRED vintages.
            </p>
          </details>
        </>
      )}
    </section>
  );
}
