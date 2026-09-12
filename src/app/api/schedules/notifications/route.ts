import { NextResponse } from "next/server";
import { drainUnreadScheduleNotifications } from "@/lib/scheduling/notification-queue";

export async function POST() {
  const notifications = await drainUnreadScheduleNotifications();

  return NextResponse.json({ notifications });
}
