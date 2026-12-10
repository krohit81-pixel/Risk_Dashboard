import { NextResponse } from "next/server";
import { getMacroOverview } from "@/lib/macro/service";
export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function GET() {
  try {
    return NextResponse.json(await getMacroOverview(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(
      {
        error:
          "Macro history store unavailable; existing Markets feeds remain available",
      },
      { status: 503 },
    );
  }
}
