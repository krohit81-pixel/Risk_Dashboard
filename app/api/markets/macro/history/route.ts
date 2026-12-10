import { NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import { MACRO_CATALOG } from "@/lib/macro/catalog";
import { loadSeries } from "@/lib/macro/store";
export const dynamic = "force-dynamic";
const load = unstable_cache(
  async (id: string) => loadSeries(id),
  ["fred-history-v1"],
  { revalidate: 900 },
);
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id");
  const config = MACRO_CATALOG.find((s) => s.id === id);
  if (!config)
    return NextResponse.json({ error: "Unknown series" }, { status: 400 });
  if (
    config.restricted &&
    process.env.FRED_RESTRICTED_HISTORY_ENABLED !== "true"
  )
    return NextResponse.json(
      {
        error:
          "Restricted history is not enabled; review source licence and access controls",
      },
      { status: 403 },
    );
  try {
    return NextResponse.json(await load(config.id), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json({ error: "History unavailable" }, { status: 503 });
  }
}
