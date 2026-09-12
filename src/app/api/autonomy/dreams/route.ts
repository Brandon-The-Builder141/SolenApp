import { NextResponse } from "next/server";
import { listDreams } from "@/lib/autonomy/dream-log";

export const runtime = "nodejs";

export async function GET() {
  const dreams = await listDreams();
  return NextResponse.json({ dreams });
}
