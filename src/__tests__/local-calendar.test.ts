import { describe, expect, it } from "vitest";
import {
  dueScheduleItems,
  nextOccurrenceMs,
  parseScheduleWhen,
  rollScheduleForward,
  type LocalScheduleItem,
} from "@/lib/scheduling/local-calendar";

describe("local calendar", () => {
  it("parses relative schedule times", () => {
    expect(parseScheduleWhen("+30m", "UTC", 1_000)).toBe(1_801_000);
    expect(parseScheduleWhen("2h", "UTC", 1_000)).toBe(7_201_000);
  });

  it("parses timezone wall-clock times", () => {
    const ms = parseScheduleWhen("2026-09-05 09:00", "America/New_York", 0);

    expect(new Date(ms).toISOString()).toBe("2026-09-05T13:00:00.000Z");
  });

  it("rolls recurring schedules forward past missed fires", () => {
    const item: LocalScheduleItem = {
      id: "one",
      title: "standup",
      nextFireAtMs: Date.parse("2026-09-01T13:00:00.000Z"),
      recurrence: "daily",
      timezone: "America/New_York",
      createdAtMs: 0,
      updatedAtMs: 0,
      active: true,
    };

    const rolled = rollScheduleForward(item, Date.parse("2026-09-05T14:00:00.000Z"));

    expect(new Date(rolled.nextFireAtMs).toISOString()).toBe("2026-09-06T13:00:00.000Z");
    expect(rolled.active).toBe(true);
  });

  it("finds due active items only", () => {
    expect(
      dueScheduleItems(
        [
          {
            id: "due",
            title: "due",
            nextFireAtMs: 1,
            recurrence: "once",
            timezone: "UTC",
            createdAtMs: 0,
            updatedAtMs: 0,
            active: true,
          },
          {
            id: "inactive",
            title: "inactive",
            nextFireAtMs: 1,
            recurrence: "once",
            timezone: "UTC",
            createdAtMs: 0,
            updatedAtMs: 0,
            active: false,
          },
        ],
        2
      ).map((item) => item.id)
    ).toEqual(["due"]);
  });

  it("keeps hourly recurrence simple and deterministic", () => {
    expect(nextOccurrenceMs(1_000, "hourly", "UTC")).toBe(3_601_000);
  });
});
