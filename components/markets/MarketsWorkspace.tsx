"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
const MacroRiskWorkspace = dynamic(
  () => import("./MacroRiskWorkspace").then((m) => m.MacroRiskWorkspace),
  {
    ssr: false,
    loading: () => (
      <p className="py-4 text-xs text-fg-muted">Loading macro analytics…</p>
    ),
  },
);
import { MarketNews } from "./MarketNews";
import {
  comparison,
  sessionComparison,
  yearToDateComparison,
  isStale,
  type MarketRow,
  type MarketsPayload,
  type MarketGroup,
} from "@/lib/marketWorkspace";
const tones = ["text-steel", "text-mizuho", "text-calm", "text-elevated"];
const changeText = (row: MarketRow) =>
  row.change === null
    ? "—"
    : `${row.change > 0 ? "+" : ""}${row.change.toFixed(2)}${row.source === "FRED" ? " bp" : "%"}`;
function Watchlist({ title, rows }: { title: string; rows: MarketRow[] }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <section className="overflow-hidden rounded-xl border border-line bg-ink-800">
      <h3 className="border-b border-line px-4 py-3 text-xs font-semibold uppercase tracking-wider text-fg">
        {title}
      </h3>
      <table className="w-full text-xs tnum">
        <thead className="text-2xs text-fg-muted">
          <tr>
            <th className="px-3 py-2 text-left font-normal sm:px-4">
              Instrument / as of UTC
            </th>
            <th className="py-2 text-right font-normal">Latest</th>
            <th className="px-3 py-2 text-right font-normal sm:px-4">Δ obs.</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr
              key={row.symbol}
              className={`border-t border-line-soft ${!expanded && index >= 5 ? "hidden xl:table-row" : ""}`}
            >
              <th
                scope="row"
                className="px-3 py-2.5 text-left font-normal sm:px-4"
              >
                <a
                  className="inline-block py-1 text-fg hover:underline"
                  href={
                    row.source === "FRED"
                      ? `https://fred.stlouisfed.org/series/${row.symbol}`
                      : `https://finance.yahoo.com/quote/${encodeURIComponent(row.symbol)}/`
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  {row.name}
                </a>
                <span className="mt-0.5 block text-[10px] text-fg-muted">
                  {row.observed
                    ? `${row.observed}${isStale(row) ? " · stale" : ""}`
                    : "Unavailable"}
                  {row.currency ? ` · ${row.currency}` : ""}
                </span>
              </th>
              <td className="whitespace-nowrap text-right text-fg">
                {row.value === null
                  ? "—"
                  : row.value.toLocaleString(undefined, {
                      maximumFractionDigits: row.source === "FRED" ? 3 : 2,
                    })}
              </td>
              <td
                className={`whitespace-nowrap px-3 text-right sm:px-4 ${row.change === null || row.change === 0 ? "text-fg-muted" : row.change > 0 ? "text-calm" : "text-stress"}`}
              >
                {changeText(row)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > 5 ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
          className="min-h-[44px] w-full border-t border-line px-4 text-left text-xs font-medium text-steel xl:hidden"
        >
          {expanded ? "Show fewer" : `View all ${rows.length} instruments`}
        </button>
      ) : null}
    </section>
  );
}
function Performance({
  rows,
  refreshKey,
}: {
  rows: MarketRow[];
  refreshKey: number;
}) {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 639px)");
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const chartWidth = compact ? 360 : 720;
  const rightEdge = chartWidth - 28;
  const [period, setPeriod] = useState<
    "1D" | "1W" | "1M" | "3M" | "6M" | "YTD"
  >("1M");
  const [shortData, setShortData] = useState<{
    period: string;
    rows: MarketRow[];
  } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (period === "1M") return;
    const controller = new AbortController();
    setShortData(null);
    setFailed(false);
    fetch(`/api/markets/chart?period=${period}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(setShortData)
      .catch((e) => {
        if (e.name !== "AbortError") setFailed(true);
      });
    return () => controller.abort();
  }, [period, refreshKey]);
  const intraday = period === "1D" || period === "1W";
  const loading = period !== "1M" && !failed && shortData?.period !== period;
  const lines =
    period === "1M"
      ? comparison(
          rows.filter((r) =>
            ["^GSPC", "^IXIC", "^FTSE", "^N225"].includes(r.symbol),
          ),
        )
      : (period === "YTD"
          ? yearToDateComparison
          : intraday
            ? sessionComparison
            : comparison)(shortData?.period === period ? shortData.rows : []);
  const pts = lines.flatMap((l) => l.points),
    dates = pts.map((p) => Date.parse(p.date)),
    values = pts.map((p) => p.value);
  const minDate = Math.min(...dates),
    maxDate = Math.max(...dates),
    lo = Math.min(-1, ...values),
    hi = Math.max(1, ...values),
    span = hi - lo;
  const x = (date: string) =>
    52 +
    ((Date.parse(date) - minDate) / Math.max(1, maxDate - minDate)) *
      (rightEdge - 52);
  const y = (v: number) => 25 + ((hi - v) / span) * 210;
  return (
    <section className="rounded-xl border border-line bg-ink-800 p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="font-semibold text-fg">Global equity performance</h3>
          <p className="mt-1 text-xs text-fg-muted">
            Local-currency price returns ·{" "}
            {period === "YTD"
              ? "since prior-year close"
              : intraday
                ? "each exchange’s own starting bar"
                : "common starting date"}
          </p>
        </div>
        <div
          role="group"
          aria-label="Chart period"
          className="grid grid-cols-3 rounded-md border border-line p-1 sm:flex sm:flex-wrap"
        >
          {(["1D", "1W", "1M", "3M", "6M", "YTD"] as const).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={period === p}
              onClick={() => setPeriod(p)}
              className={`min-h-[44px] min-w-[48px] rounded px-3 py-2 text-xs ${period === p ? "bg-steel/15 text-steel" : "text-fg-muted hover:text-fg"}`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>
      {pts.length ? (
        <>
          <svg
            viewBox={`0 0 ${chartWidth} 275`}
            role="img"
            aria-label={`${period} relative performance of available global indices. End returns are listed below.`}
            className="mt-5 w-full"
          >
            {[0, 1, 2, 3, 4].map((i) => {
              const v = lo + (i * span) / 4;
              return (
                <g key={i}>
                  <line
                    x1="52"
                    x2={rightEdge}
                    y1={y(v)}
                    y2={y(v)}
                    stroke="rgb(var(--line))"
                  />
                  <text
                    x="4"
                    y={y(v) + 4}
                    fill="rgb(var(--fg-muted))"
                    fontSize="11"
                  >
                    {v.toFixed(1)}%
                  </text>
                </g>
              );
            })}
            <line
              x1="52"
              x2={rightEdge}
              y1={y(0)}
              y2={y(0)}
              stroke="rgb(var(--fg-muted))"
              strokeDasharray="3 4"
            />
            {lines.map((line, i) => (
              <polyline
                key={line.symbol}
                points={line.points
                  .map((p) => `${x(p.date)},${y(p.value)}`)
                  .join(" ")}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className={tones[i]}
              />
            ))}
            {lines
              .filter((line) => line.points.length === 1)
              .map((line, i) => (
                <circle
                  key={line.symbol}
                  cx={x(line.points[0].date)}
                  cy={y(line.points[0].value)}
                  r="3"
                  fill="currentColor"
                  className={tones[lines.indexOf(line)]}
                />
              ))}
            <text x="52" y="266" fill="rgb(var(--fg-muted))" fontSize="11">
              {new Date(minDate)
                .toISOString()
                .slice(!intraday || !compact ? 0 : 11, !intraday ? 10 : 16)
                .replace("T", " ")}
            </text>
            <text
              x={rightEdge}
              y="266"
              textAnchor="end"
              fill="rgb(var(--fg-muted))"
              fontSize="11"
            >
              {new Date(maxDate)
                .toISOString()
                .slice(!intraday || !compact ? 0 : 11, !intraday ? 10 : 16)
                .replace("T", " ")}
            </text>
          </svg>
          <ul className="grid grid-cols-2 gap-2 text-xs tnum">
            {lines.map((l, i) => (
              <li
                key={l.symbol}
                className={`flex min-w-0 flex-col justify-between gap-1 rounded-lg bg-ink-850 p-2 sm:flex-row sm:flex-wrap ${tones[i]}`}
              >
                <span>{l.name}</span>
                <span>
                  {l.points.at(-1)!.value.toFixed(2)}%
                  {intraday ? (
                    <small className="block text-[9px] sm:ml-1 sm:inline">
                      ({l.points.at(-1)!.date.slice(0, 10)})
                    </small>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="flex h-64 items-center justify-center text-sm text-fg-muted">
          {loading
            ? "Loading chart observations…"
            : failed
              ? "Chart request failed. Switch period or Refresh Markets to retry."
              : "Comparison history unavailable. No sample prices displayed."}
        </p>
      )}
      <p className="mt-4 text-[10px] leading-relaxed text-fg-muted">
        {period === "1D"
          ? "Latest available trading session · 5-minute bars."
          : period === "1W"
            ? "Last 5 trading sessions · 30-minute bars."
            : period === "3M"
              ? "Daily bars over three months."
              : period === "6M"
                ? "Daily bars over six months."
                : period === "YTD"
                  ? "Daily bars since January 1; returns include the first trading day’s move from the prior-year close. A missing prior-year close makes the series unavailable."
                  : "Daily bars over one month."}{" "}
        Axis times are UTC. Short views start each index at its own first bar;
        session dates can differ and returns are not synchronized. Observations
        may include an unfinished session. Exchanges close at different times;
        holidays are not forward-filled. Price returns exclude dividends and FX
        effects.
      </p>
    </section>
  );
}
export function MarketsWorkspace() {
  const [data, setData] = useState<MarketsPayload | null>(null),
    [error, setError] = useState(false),
    [attempt, setAttempt] = useState(0),
    [refreshing, setRefreshing] = useState(false),
    [newsRefreshing, setNewsRefreshing] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const load = () => {
      setError(false);
      setRefreshing(true);
      fetch("/api/markets", { signal: controller.signal, cache: "no-store" })
        .then((r) => {
          if (!r.ok) throw Error();
          return r.json();
        })
        .then(setData)
        .catch((e) => {
          if (e.name !== "AbortError") setError(true);
        })
        .finally(() => {
          if (!controller.signal.aborted) setRefreshing(false);
        });
    };
    load();
    return () => {
      controller.abort();
    };
  }, [attempt]);
  const group = (g: MarketGroup) =>
    data?.rows.filter((r) => r.group === g) ?? [];
  return (
    <div className="mb-6 min-w-0 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] uppercase tracking-[0.2em] text-steel">
            Market intelligence / v6
          </p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-fg">
            The global market pulse
          </h2>
          <p className="mt-1 text-xs text-fg-muted">
            Delayed observations. A market monitor alongside your frozen
            editorial briefing.
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:gap-3">
          <button
            type="button"
            onClick={() => setAttempt((a) => a + 1)}
            disabled={refreshing || newsRefreshing}
            aria-busy={refreshing || newsRefreshing}
            className="min-h-[44px] rounded-lg border border-steel/40 bg-steel/10 px-3 py-2 text-xs font-medium text-steel disabled:opacity-50"
          >
            {refreshing || newsRefreshing ? "Refreshing…" : "↻ Refresh Markets"}
          </button>
          <span
            role="status"
            className="rounded-full border border-line px-3 py-1.5 text-[10px] text-fg-muted"
          >
            {data
              ? `Feed fetched ${new Date(data.fetchedISO).toLocaleString()}`
              : "Connecting to sources…"}
          </span>
        </div>
      </div>
      <div className="rounded-lg border border-line bg-ink-850 px-4 py-2 text-[11px] leading-relaxed text-fg-muted">
        Yahoo Finance · FRED · cached for up to 1 minute · observation dates
        shown per row · stale after 4 calendar days. Green / red means price up
        / down, not risk good / bad. FRED changes are basis points.
      </div>
      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-elevated/40 p-5 text-sm text-fg"
        >
          Market feed could not be loaded.{" "}
          <button
            onClick={() => setAttempt((a) => a + 1)}
            className="ml-2 underline"
          >
            Retry
          </button>
        </div>
      ) : !data ? (
        <div
          role="status"
          className="rounded-xl border border-line p-12 text-center text-sm text-fg-muted"
        >
          Loading market observations…
        </div>
      ) : (
        <>
          {data.rows.every((row) => row.value === null) ? (
            <p
              role="status"
              className="rounded-lg border border-elevated/40 p-3 text-xs text-elevated"
            >
              No source observations are available. Yahoo may be rate-limited;
              FRED requires a configured API key. No sample prices are shown.
            </p>
          ) : null}
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(260px,1fr)_minmax(420px,2fr)_minmax(260px,1fr)]">
            <div className="order-2 min-w-0 xl:order-1">
              <Watchlist
                title="Global indices"
                rows={group("Global indices")}
              />
            </div>
            <div className="order-1 min-w-0 space-y-4 xl:order-2">
              <Performance rows={data.rows} refreshKey={attempt} />
              <section className="rounded-xl border border-line bg-ink-800 p-5">
                <h3 className="text-sm font-semibold text-fg">
                  US sector performance
                </h3>
                <p className="mt-1 text-[11px] text-fg-muted">
                  ETF proxies · latest vs prior observation · not a risk heat
                  map
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2 min-[360px]:grid-cols-3 sm:grid-cols-4">
                  {group("US sector ETFs").map((r) => (
                    <div
                      key={r.symbol}
                      className={`rounded-lg border p-3 ${r.change === null || r.change === 0 ? "border-line bg-ink-850 text-fg-muted" : r.change > 0 ? "border-calm/25 bg-calm/10 text-calm" : "border-stress/25 bg-stress/10 text-stress"}`}
                    >
                      <div className="text-[10px]">{r.name}</div>
                      <div className="mt-2 text-sm font-semibold tnum">
                        {changeText(r)}
                      </div>
                      <div className="mt-1 text-[9px]">
                        {r.symbol} · {r.observed ?? "Unavailable"}
                        {isStale(r) ? " · stale" : ""}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
            <div className="order-3 min-w-0 space-y-4">
              <Watchlist
                title="FX, commodities & volatility"
                rows={group("FX & commodities")}
              />
              <MarketNews
                refreshKey={attempt}
                onLoadingChange={setNewsRefreshing}
              />
            </div>
          </div>
          <div className="grid items-start gap-4 lg:grid-cols-3">
            <Watchlist
              title="Rates, funding & credit"
              rows={group("Rates & credit")}
            />
            <Watchlist
              title="Global bank watch · US listings"
              rows={group("Bank watch")}
            />
            <section className="rounded-xl border border-line bg-ink-800 p-5">
              <p className="text-[10px] uppercase tracking-widest text-steel">
                CRO watch / discussion prompts
              </p>
              <h3 className="mt-3 text-lg font-semibold text-fg">
                Turn moves into questions
              </h3>
              <ul className="mt-4 space-y-4 text-xs leading-relaxed text-fg-muted">
                <li>
                  <strong className="text-fg">Rates & funding:</strong> What
                  would a steeper curve or higher overnight funding cost do to
                  NII, deposit pricing and collateral?
                </li>
                <li>
                  <strong className="text-fg">Credit & banks:</strong> Are wider
                  credit spreads and weaker bank equities corroborating
                  counterparty or refinancing stress?
                </li>
                <li>
                  <strong className="text-fg">FX & commodities:</strong> Where
                  do currency and energy moves create margin calls or pressure
                  vulnerable borrowers?
                </li>
              </ul>
              <p className="mt-5 border-t border-line pt-3 text-[10px] leading-relaxed text-fg-muted">
                Standing discussion prompts, not AI-generated findings or
                portfolio-specific advice. See the weekly assessments below for
                editorial risk context.
              </p>
            </section>
          </div>
        </>
      )}
      <MacroRiskWorkspace refreshKey={attempt} />
    </div>
  );
}
