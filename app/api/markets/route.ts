import { storedMarketRow } from "@/lib/macro/store";
import { NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import {
  MARKET_UNIVERSE,
  emptyRow,
  parseYahoo,
  parseFred,
  type MarketRow,
} from "@/lib/marketWorkspace";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
const load = unstable_cache(
  async () => {
    const rows: MarketRow[] = [];
    // Bound fan-out and per-request latency. No arbitrary ticker proxy is exposed publicly.
    for (let i = 0; i < MARKET_UNIVERSE.length; i += 8) {
      rows.push(
        ...(await Promise.all(
          MARKET_UNIVERSE.slice(i, i + 8).map(async (item) => {
            if (item.source === "FRED") {
              const stored = await storedMarketRow(item.symbol);
              if (stored) return parseFred(item, stored);
            }
            if (item.source === "FRED" && !process.env.FRED_API_KEY)
              return emptyRow(item);
            const url =
              item.source === "FRED"
                ? `https://api.stlouisfed.org/fred/series/observations?series_id=${item.symbol}&api_key=${encodeURIComponent(process.env.FRED_API_KEY!)}&file_type=json&sort_order=desc&limit=30`
                : `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(item.symbol)}?range=1mo&interval=1d`;
            try {
              const res = await fetch(url, {
                headers: {
                  "User-Agent": "Mozilla/5.0",
                  Accept: "application/json",
                },
                signal: AbortSignal.timeout(7000),
                cache: "no-store",
              });
              if (!res.ok) {
                console.warn(`[markets] ${item.symbol}: HTTP ${res.status}`);
                return emptyRow(item);
              }
              const body: unknown = await res.json();
              return item.source === "FRED"
                ? parseFred(item, body)
                : parseYahoo(item, body);
            } catch {
              console.warn(`[markets] ${item.symbol}: provider unavailable`);
              return emptyRow(item);
            }
          }),
        )),
      );
    }
    return { fetchedISO: new Date().toISOString(), rows };
  },
  ["markets-workspace-v6"],
  { revalidate: 60 },
);
export async function GET() {
  try {
    return NextResponse.json(await load(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(
      { error: "Market feed unavailable" },
      { status: 503 },
    );
  }
}
