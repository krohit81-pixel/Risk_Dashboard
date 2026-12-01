import { NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import { parseMarketNews, selectMarketNews } from "@/lib/marketNews";
export const dynamic = "force-dynamic";
export const maxDuration = 15;
const feeds = [
  {
    source: "CNBC Markets",
    url: "https://www.cnbc.com/id/100003114/device/rss/rss.html",
  },
  {
    source: "Yahoo Finance",
    url: "https://finance.yahoo.com/rss/headline?s=JPM,BAC,C,GS,MS,MFG,%5EGSPC,%5ENSEI&region=US&lang=en-US",
  },
];
const load = unstable_cache(
  async () => {
    const results = await Promise.all(
      feeds.map(async (feed) => {
        try {
          const res = await fetch(feed.url, {
            signal: AbortSignal.timeout(6000),
            cache: "no-store",
            headers: { "User-Agent": "Mozilla/5.0" },
          });
          if (!res.ok) throw Error();
          return parseMarketNews(await res.text(), feed.source);
        } catch {
          console.warn(`[market-news] ${feed.source}: unavailable`);
          return [];
        }
      }),
    );
    return {
      fetchedISO: new Date().toISOString(),
      stories: selectMarketNews(results.flat()),
    };
  },
  ["market-news-v6"],
  { revalidate: 900 },
);
export async function GET() {
  try {
    return NextResponse.json(await load(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(
      { error: "Headlines unavailable" },
      { status: 503 },
    );
  }
}
