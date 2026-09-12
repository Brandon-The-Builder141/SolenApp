import { NextResponse } from "next/server";
import { deliverPendingScheduleNotifications, fireDueLocalSchedules, formatScheduleForPrompt } from "@/lib/scheduling/local-store";
import { enqueueScheduleNotifications } from "@/lib/scheduling/notification-queue";

export async function POST() {
  const result = await fireDueLocalSchedules();
  const notifications = await deliverPendingScheduleNotifications(enqueueScheduleNotifications);

  return NextResponse.json({
    fired: result.fired.map((item) => ({
      id: item.id,
      title: item.title,
      summary: formatScheduleForPrompt(item),
      recurrence: item.recurrence,
      active: item.active,
    })),
    notifications,
  });
}
