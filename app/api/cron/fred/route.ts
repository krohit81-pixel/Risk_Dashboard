import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { syncMacro } from "@/lib/macro/sync";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET,
    auth = request.headers.get("authorization") ?? "";
  if (
    !secret ||
    Buffer.byteLength(auth) !== Buffer.byteLength(`Bearer ${secret}`) ||
    !timingSafeEqual(Buffer.from(auth), Buffer.from(`Bearer ${secret}`))
  )
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const result = await syncMacro();
    return NextResponse.json(result, { status: result.ok ? 200 : 503 });
  } catch {
    return NextResponse.json(
      {
        error:
          "FRED sync unavailable; check server configuration and database migration",
      },
      { status: 503 },
    );
  }
}
