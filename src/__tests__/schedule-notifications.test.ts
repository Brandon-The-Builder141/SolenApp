import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalScheduleItem } from "@/lib/scheduling/local-calendar";
import {
  drainUnreadScheduleNotifications,
  enqueueScheduleNotifications,
} from "@/lib/scheduling/notification-queue";

const STORE_DIR = path.join(process.cwd(), ".solen-test", "schedule-notifications");
const ORIGINAL_ENV = { ...process.env };

function schedule(overrides: Partial<LocalScheduleItem> = {}): LocalScheduleItem {
  return {
    id: "schedule-one",
    title: "Check laundry",
    nextFireAtMs: Date.parse("2026-09-05T12:30:00.000Z"),
    recurrence: "once",
    timezone: "America/New_York",
    createdAtMs: 0,
    updatedAtMs: 0,
    active: true,
    ...overrides,
  };
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-09-05T12:31:00.000Z"));
  process.env.SOLEN_SCHEDULE_STORE_DIR = STORE_DIR;
  await mkdir(STORE_DIR, { recursive: true });
});

afterEach(async () => {
  vi.useRealTimers();
  process.env = { ...ORIGINAL_ENV };
  await rm(STORE_DIR, { recursive: true, force: true });
});

describe("schedule notification queue", () => {
  it("enqueues and drains unread fired reminders", async () => {
    const queued = await enqueueScheduleNotifications([schedule()]);

    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({
      scheduleId: "schedule-one",
      title: "Check laundry",
      readAtMs: null,
    });

    const drained = await drainUnreadScheduleNotifications();
    const drainedAgain = await drainUnreadScheduleNotifications();

    expect(drained).toHaveLength(1);
    expect(drained[0].title).toBe("Check laundry");
    expect(drainedAgain).toEqual([]);
  });

  it("does not duplicate the same schedule fire", async () => {
    await enqueueScheduleNotifications([schedule()]);
    const duplicate = await enqueueScheduleNotifications([schedule()]);

    expect(duplicate).toEqual([]);
    expect(await drainUnreadScheduleNotifications()).toHaveLength(1);
  });
});
