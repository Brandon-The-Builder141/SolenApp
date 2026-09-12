import { describe, expect, it } from "vitest";
import {
  adaptReminderSignals,
  adaptStalledConversationSignals,
  adaptRepeatedUnresolvedSignals,
  adaptIdleConnectionSignals,
  type ConversationEvidence,
} from "@/lib/autonomy/signal-adapters";
import type { LocalScheduleItem } from "@/lib/scheduling/local-calendar";

const HOUR = 3600000;
const DAY = 24 * HOUR;
const now = Date.UTC(2026, 8, 7, 12);
const topics = [{ topic: "Solen", keywords: ["Solen"] }];
const message = (
  id: string,
  daysAgo: number,
  content: string,
  conversationId = id
): ConversationEvidence => ({
  id,
  conversationId,
  createdAtMs: now - daysAgo * DAY,
  role: "user",
  content,
});
const history = [
  message("a", 6, "I'm working on Solen."),
  message("b", 5, "Still building Solen."),
  message("c", 4, "Solen has a blocker."),
];
const schedule: LocalScheduleItem = {
  id: "reminder-1",
  title: "Review Solen",
  nextFireAtMs: now - 6 * HOUR,
  active: true,
  recurrence: "once",
  timezone: "America/New_York",
  createdAtMs: now - DAY,
  updatedAtMs: now - DAY,
};

describe("reminder pressure adapter", () => {
  it("emits a stable occurrence key for overdue reminders, with increasing confidence", () => {
    const input = { schedules: [schedule], notifications: [] };
    const [first] = adaptReminderSignals(input, now);
    const [later] = adaptReminderSignals(input, now + HOUR);
    expect(first.signal.bucket).toBe("follow_up");
    expect(first.signal.topic).toBe("review solen");
    expect(later.signal.confidence).toBeGreaterThan(first.signal.confidence!);
    expect(later.signal.key).toBe(first.signal.key);
    expect(later.proposal.contentKey).toBe(first.proposal.contentKey);
  });
  it("does not emit for future, recently due, cancelled, or handled reminders", () => {
    for (const item of [
      { ...schedule, nextFireAtMs: now + HOUR },
      { ...schedule, nextFireAtMs: now - 1000 },
      { ...schedule, active: false },
    ]) {
      expect(adaptReminderSignals({ schedules: [item], notifications: [] }, now)).toEqual([]);
    }
    expect(
      adaptReminderSignals(
        {
          schedules: [schedule],
          notifications: [],
          handledOccurrenceIds: [`${schedule.id}:${schedule.nextFireAtMs}`],
        },
        now
      )
    ).toEqual([]);
  });
  it("uses fired occurrence evidence, deduplicates sources, and requires known absence of interaction", () => {
    const notification = {
      id: `${schedule.id}:${schedule.nextFireAtMs}`,
      scheduleId: schedule.id,
      title: schedule.title,
      summary: "Reminder",
      recurrence: "once" as const,
      firedAtMs: now - HOUR,
      readAtMs: now - HOUR / 2,
    };
    const input = {
      schedules: [schedule],
      notifications: [notification],
      lastInteractionAtMs: now - 2 * HOUR,
    };
    expect(adaptReminderSignals(input, now)).toHaveLength(1);
    expect(adaptReminderSignals({ ...input, lastInteractionAtMs: now }, now)).toEqual([]);
    expect(adaptReminderSignals({ ...input, lastInteractionAtMs: undefined }, now)).toEqual([]);
  });
});

describe("stalled conversation adapter", () => {
  it("detects a pause beyond the observed daily pace as planning pressure", () => {
    const [item] = adaptStalledConversationSignals(history, topics, now);
    expect(item.signal.bucket).toBe("planning");
    expect(item.signal.confidence).toBeGreaterThan(0.35);
    expect(item.proposal.relevance).toBeGreaterThanOrEqual(0.64);
    expect(adaptStalledConversationSignals(history, topics, now + HOUR)[0].signal.key).toBe(
      item.signal.key
    );
  });
  it("does not treat recent activity, insufficient cadence, or resolved work as stalled", () => {
    expect(
      adaptStalledConversationSignals(
        [...history, message("d", 0, "Working on Solen now")],
        topics,
        now
      )
    ).toEqual([]);
    expect(adaptStalledConversationSignals(history.slice(0, 2), topics, now)).toEqual([]);
    expect(
      adaptStalledConversationSignals([...history, message("d", 3, "Solen is done.")], topics, now)
    ).toEqual([]);
  });
});

describe("repeated unresolved adapter", () => {
  it("emits concern for the same unfinished topic in three separate conversations", () => {
    const [item] = adaptRepeatedUnresolvedSignals(history, topics, now);
    expect(item.signal.bucket).toBe("concern");
    expect(item.evidence.sourceIds).toEqual(["a", "b", "c"]);
    expect(
      adaptRepeatedUnresolvedSignals(
        [...history, message("d", 0, "Solen is still not fixed.")],
        topics,
        now
      )[0].proposal.contentKey
    ).toBe(item.proposal.contentKey);
  });
  it("ignores repeats within one conversation and suppresses resolved topics", () => {
    expect(
      adaptRepeatedUnresolvedSignals(
        history.map((item) => ({ ...item, conversationId: "one" })),
        topics,
        now
      )
    ).toEqual([]);
    expect(
      adaptRepeatedUnresolvedSignals([...history, message("d", 0, "Solen is fixed.")], topics, now)
    ).toEqual([]);
  });
  it("does not treat assistant claims, negations, or unrelated resolutions as proof of completion", () => {
    const extra = [
      message("d", 0, "Solen isn't fixed. Laundry is done."),
      { ...message("e", 0, "Solen is fixed."), role: "assistant" as const },
    ];
    expect(adaptRepeatedUnresolvedSignals([...history, ...extra], topics, now)).toHaveLength(1);
  });
  it("ignores duplicate messages, future evidence, and stale history", () => {
    expect(
      adaptRepeatedUnresolvedSignals([history[0], history[0], history[0]], topics, now)
    ).toEqual([]);
    expect(adaptRepeatedUnresolvedSignals(history, topics, now + 8 * DAY)).toEqual([]);
    expect(
      adaptRepeatedUnresolvedSignals(
        history.map((item) => ({ ...item, createdAtMs: now + DAY })),
        topics,
        now
      )
    ).toEqual([]);
  });
});

describe("idle connection adapter", () => {
  const reminders = { schedules: [], notifications: [], lastInteractionAtMs: now - 3 * HOUR };

  it("proposes a casual connection signal after a couple hours of silence with a real topic", () => {
    const [item] = adaptIdleConnectionSignals(reminders, history, topics, now);
    expect(item.signal.bucket).toBe("connection");
    expect(item.proposal.topic).toBe("solen");
    expect(item.proposal.relevance).toBeGreaterThanOrEqual(0.64);
    expect(item.signal.maxAgeMs).toBe(24 * HOUR);
  });

  it("does not fire before the idle threshold or without a real topic", () => {
    expect(
      adaptIdleConnectionSignals(
        { ...reminders, lastInteractionAtMs: now - HOUR },
        history,
        topics,
        now
      )
    ).toEqual([]);
    expect(adaptIdleConnectionSignals(reminders, history, [], now)).toEqual([]);
  });

  it("does not fire without a recorded last interaction or with stale/future evidence", () => {
    expect(
      adaptIdleConnectionSignals({ schedules: [], notifications: [] }, history, topics, now)
    ).toEqual([]);
    expect(
      adaptIdleConnectionSignals(
        { ...reminders, lastInteractionAtMs: now + HOUR },
        history,
        topics,
        now
      )
    ).toEqual([]);
    expect(
      adaptIdleConnectionSignals(
        { ...reminders, lastInteractionAtMs: now - 30 * DAY },
        history,
        topics,
        now
      )
    ).toEqual([]);
  });
});
