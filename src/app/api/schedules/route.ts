import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  cancelLocalSchedule,
  createLocalSchedule,
  formatScheduleForPrompt,
  listLocalSchedules,
} from "@/lib/scheduling/local-store";
import { RECURRENCES } from "@/lib/scheduling/local-calendar";

const createScheduleSchema = z.object({
  title: z.string().trim().min(1).max(180),
  when: z.string().trim().min(1).max(120),
  details: z.string().trim().max(1000).optional(),
  recurrence: z.enum(RECURRENCES).optional().default("once"),
  timezone: z.string().trim().min(1).max(80).optional(),
});

const cancelScheduleSchema = z.object({
  id: z.string().trim().min(1),
});

function scheduleJson(item: Awaited<ReturnType<typeof listLocalSchedules>>[number]) {
  return {
    id: item.id,
    title: item.title,
    details: item.details ?? null,
    nextFireAtMs: item.nextFireAtMs,
    recurrence: item.recurrence,
    timezone: item.timezone,
    active: item.active,
    summary: formatScheduleForPrompt(item),
  };
}

export async function GET() {
  const items = await listLocalSchedules();
  return NextResponse.json({ schedules: items.map(scheduleJson) });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = createScheduleSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid schedule request." }, { status: 400 });
  }

  try {
    const item = await createLocalSchedule(parsed.data);
    return NextResponse.json({ schedule: scheduleJson(item) }, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not create schedule." },
      { status: 400 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = cancelScheduleSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid cancel request." }, { status: 400 });
  }

  try {
    const item = await cancelLocalSchedule(parsed.data.id);
    return NextResponse.json({ schedule: scheduleJson(item) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Could not cancel schedule." },
      { status: 404 }
    );
  }
}
