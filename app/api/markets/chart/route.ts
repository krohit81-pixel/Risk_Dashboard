import { NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import { MARKET_UNIVERSE, parseYahoo, emptyRow } from "@/lib/marketWorkspace";
export const dynamic = "force-dynamic";
export const maxDuration = 15;
const load = unstable_cache(
  async (period: "1D" | "1W") => {
    const range = period === "1D" ? "1d" : "5d",
      interval = period === "1D" ? "5m" : "30m";
    const rows = await Promise.all(
      MARKET_UNIVERSE.filter((item) =>
        ["^GSPC", "^IXIC", "^FTSE", "^N225"].includes(item.symbol),
      ).map(async (item) => {
        try {
          const response = await fetch(
            `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(item.symbol)}?range=${range}&interval=${interval}`,
            {
              cache: "no-store",
              signal: AbortSignal.timeout(7000),
              headers: {
                "User-Agent": "Mozilla/5.0",
                Accept: "application/json",
              },
            },
          );
          if (!response.ok) throw Error();
          return parseYahoo(item, await response.json(), true);
        } catch {
          console.warn(`[markets-chart] ${item.symbol}: unavailable`);
          return emptyRow(item);
        }
      }),
    );
    return { period, fetchedISO: new Date().toISOString(), rows };
  },
  ["markets-chart-v1"],
  { revalidate: 60 },
);
export async function GET(request: Request) {
  const period = new URL(request.url).searchParams.get("period");
  if (period !== "1D" && period !== "1W")
    return NextResponse.json({ error: "Choose 1D or 1W" }, { status: 400 });
  try {
    return NextResponse.json(await load(period), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json({ error: "Chart unavailable" }, { status: 503 });
  }
}
