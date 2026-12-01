/** Public, delayed observations only. This feed never substitutes editorial/sample data. */
export type MarketGroup =
  | "Global indices"
  | "US sector ETFs"
  | "Bank watch"
  | "FX & commodities"
  | "Rates & credit";
export interface Instrument {
  symbol: string;
  name: string;
  group: MarketGroup;
  unit?: string;
  source: "Yahoo Finance" | "FRED";
}
export interface MarketPoint {
  date: string;
  value: number;
}
export interface MarketRow extends Instrument {
  value: number | null;
  change: number | null;
  observed: string | null;
  currency: string;
  points: MarketPoint[];
}
export interface MarketsPayload {
  fetchedISO: string;
  rows: MarketRow[];
}
const instruments = (group: MarketGroup, pairs: string[][]): Instrument[] =>
  pairs.map(([symbol, name]) => ({
    symbol,
    name,
    group,
    source: "Yahoo Finance",
  }));
export const MARKET_UNIVERSE: Instrument[] = [
  ...instruments("Global indices", [
    ["^GSPC", "S&P 500"],
    ["^IXIC", "Nasdaq"],
    ["^DJI", "Dow Jones"],
    ["^FTSE", "FTSE 100"],
    ["^GDAXI", "DAX"],
    ["^N225", "Nikkei 225"],
    ["^HSI", "Hang Seng"],
    ["^NSEI", "India · Nifty 50"],
    ["^BSESN", "India · Sensex"],
    ["^KS11", "South Korea · KOSPI"],
    ["000001.SS", "Shanghai Composite"],
    ["^STI", "Singapore · STI"],
    ["^AXJO", "Australia · ASX 200"],
    ["^STOXX50E", "Euro Stoxx 50"],
  ]),
  ...instruments("US sector ETFs", [
    ["XLK", "Technology"],
    ["XLF", "Financials"],
    ["XLE", "Energy"],
    ["XLV", "Healthcare"],
    ["XLI", "Industrials"],
    ["XLP", "Staples"],
    ["XLY", "Discretionary"],
    ["XLU", "Utilities"],
    ["XLB", "Materials"],
    ["XLRE", "Real estate"],
    ["XLC", "Communication"],
  ]),
  ...instruments("Bank watch", [
    ["JPM", "JPMorgan"],
    ["BAC", "Bank of America"],
    ["C", "Citigroup"],
    ["GS", "Goldman Sachs"],
    ["MS", "Morgan Stanley"],
    ["MFG", "Mizuho ADR"],
    ["UBS", "UBS"],
    ["BCS", "Barclays ADR"],
    ["MUFG", "MUFG ADR"],
    ["SMFG", "SMBC Group ADR"],
    ["NMR", "Nomura ADR"],
  ]),
  ...instruments("FX & commodities", [
    ["JPY=X", "USD / JPY"],
    ["INR=X", "USD / INR"],
    ["EURUSD=X", "EUR / USD"],
    ["GBPUSD=X", "GBP / USD"],
    ["BZ=F", "Brent futures"],
    ["GC=F", "Gold futures"],
    ["HG=F", "Copper futures"],
    ["^VIX", "VIX"],
  ]),
  ...[
    ["DGS2", "US Treasury 2Y"],
    ["DGS10", "US Treasury 10Y"],
    ["DGS30", "US Treasury 30Y"],
    ["SOFR", "SOFR"],
    ["BAMLC0A0CM", "US IG OAS"],
    ["BAMLH0A0HYM2", "US HY OAS"],
  ].map(([symbol, name]): Instrument => ({
    symbol,
    name,
    group: "Rates & credit",
    source: "FRED",
    unit: "%",
  })),
];
const finite = (x: unknown): x is number =>
  typeof x === "number" && Number.isFinite(x);
export function emptyRow(item: Instrument): MarketRow {
  return {
    ...item,
    value: null,
    change: null,
    observed: null,
    currency: "",
    points: [],
  };
}
export function parseYahoo(
  item: Instrument,
  body: unknown,
  intraday = false,
): MarketRow {
  // Provider JSON is untrusted: validate every numeric observation and date before display.
  const r = (
    body as {
      chart?: {
        result?: Array<{
          meta?: { currency?: string; regularMarketTime?: number };
          timestamp?: number[];
          indicators?: { quote?: Array<{ close?: unknown[] }> };
        }>;
      };
    }
  )?.chart?.result?.[0];
  const closes = r?.indicators?.quote?.[0]?.close ?? [];
  const points: MarketPoint[] = [];
  for (let i = 0; i < (r?.timestamp?.length ?? 0); i++) {
    const t = r!.timestamp![i],
      v = closes[i];
    if (
      finite(t) &&
      t > 0 &&
      t <= Date.now() / 1000 + 86400 &&
      finite(v) &&
      v > 0
    )
      points.push({
        date: intraday
          ? new Date(t * 1000).toISOString()
          : new Date(t * 1000).toISOString().slice(0, 10),
        value: v,
      });
  }
  const clean = Array.from(
    new Map(points.map((p) => [p.date, p])).values(),
  ).sort((a, b) => a.date.localeCompare(b.date));
  if (clean.length < 2) return emptyRow(item);
  const latest = clean[clean.length - 1],
    prior = clean[clean.length - 2];
  // Daily chart bars may include the current session: label them as latest observations, not closes.
  return {
    ...item,
    value: latest.value,
    change: (latest.value / prior.value - 1) * 100,
    observed: latest.date.slice(0, 10),
    currency: typeof r?.meta?.currency === "string" ? r.meta.currency : "",
    points: clean,
  };
}
export function parseFred(item: Instrument, body: unknown): MarketRow {
  const obs = (
    body as { observations?: Array<{ date: string; value: string }> }
  )?.observations;
  if (!Array.isArray(obs)) return emptyRow(item);
  const points = obs
    .filter(
      (o) =>
        o &&
        typeof o.date === "string" &&
        typeof o.value === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(o.date) &&
        Number.isFinite(Date.parse(o.date)) &&
        o.date <= new Date().toISOString().slice(0, 10) &&
        o.value.trim() !== "" &&
        o.value !== "." &&
        Number.isFinite(Number(o.value)),
    )
    .map((o) => ({ date: o.date, value: Number(o.value) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  if (points.length < 2) return emptyRow(item);
  const last = points[points.length - 1];
  return {
    ...item,
    value: last.value,
    change: (last.value - points[points.length - 2].value) * 100,
    observed: last.date,
    currency: "%",
    points,
  };
}
/** Align on a common dated baseline; no fabricated observations or holiday forward filling. */
export function comparison(rows: MarketRow[]) {
  const usable = rows.filter((r) => r.points.length >= 2);
  if (!usable.length) return [];
  const start = usable[0].points.find((p) =>
    usable.every((r) => r.points.some((q) => q.date === p.date)),
  )?.date;
  if (!start) return [];
  return usable.map((r) => {
    const base = r.points.find((p) => p.date === start)!.value;
    return {
      symbol: r.symbol,
      name: r.name,
      points: r.points
        .filter((p) => p.date >= start)
        .map((p) => ({ date: p.date, value: (p.value / base - 1) * 100 })),
    };
  });
}
export function isStale(row: MarketRow, now = Date.now()) {
  return (
    !!row.observed &&
    now - Date.parse(row.observed + "T23:59:59Z") > 4 * 86400000
  );
}

/** Short windows compare each exchange from its own first available bar, not a shared instant. */
export function sessionComparison(rows: MarketRow[]) {
  return rows
    .filter((row) => row.points.length >= 2)
    .map((row) => ({
      symbol: row.symbol,
      name: row.name,
      points: row.points.map((p) => ({
        date: p.date,
        value: (p.value / row.points[0].value - 1) * 100,
      })),
    }));
}

/** True YTD price returns use each index’s final observation before January 1. */
export function yearToDateComparison(
  rows: MarketRow[],
  year = new Date().getUTCFullYear(),
) {
  const start = `${year}-01-01`;
  return rows.flatMap((row) => {
    const base = row.points.filter((p) => p.date < start).at(-1);
    const points = row.points.filter(
      (p) => p.date >= start && p.date < `${year + 1}-01-01`,
    );
    return base && points.length >= 1
      ? [
          {
            symbol: row.symbol,
            name: row.name,
            points: points.map((p) => ({
              date: p.date,
              value: (p.value / base.value - 1) * 100,
            })),
          },
        ]
      : [];
  });
}
