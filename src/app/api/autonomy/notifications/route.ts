import { NextResponse } from "next/server";
import { drainUnreadAutonomyMessages } from "@/lib/autonomy/outbox";

export const runtime = "nodejs";

export async function POST() {
  const messages = await drainUnreadAutonomyMessages();
  return NextResponse.json({ messages });
}
