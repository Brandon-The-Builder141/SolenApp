import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/autonomy/tick/route";
import { loadPressureState, savePressureState } from "@/lib/autonomy/local-store";
import { recordChatObservation, loadAutonomyEvidence } from "@/lib/autonomy/evidence-store";
import { recordPressureDismissal, setUserBusy, snoozePressureTopic } from "@/lib/autonomy/pressure";
import { readAutonomyLog } from "@/lib/autonomy/observation-log";
import { drainUnreadAutonomyMessages } from "@/lib/autonomy/outbox";

const generateWithOllamaMock = vi.hoisted(() =>
  // Generic by default so existing "no delivery" tests keep their old meaning:
  // the quality filter rejects this on both attempts.
  vi.fn(async () => ({ content: "Just checking in, hope you're doing well." }))
);
vi.mock("@/lib/ai/ollama", () => ({ generateWithOllama: generateWithOllamaMock }));

let directory: string;
const original = { ...process.env };
beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "solen-autonomy-test-"));
  process.env.SOLEN_AUTONOMY_STORE_DIR = directory;
  process.env.SOLEN_SCHEDULE_STORE_DIR = directory;
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 8, 7, 12));
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  generateWithOllamaMock.mockClear();
  generateWithOllamaMock.mockImplementation(async () => ({
    content: "Just checking in, hope you're doing well.",
  }));
  process.env = { ...original };
  await rm(directory, { recursive: true, force: true });
});

async function overdueReminder() {
  const now = Date.now();
  await writeFile(
    path.join(directory, "schedules.json"),
    JSON.stringify({
      items: [
        {
          id: "test-reminder",
          title: "Review project",
          active: true,
          nextFireAtMs: now - 86400000,
          createdAtMs: now - 2 * 86400000,
          updatedAtMs: now - 2 * 86400000,
          recurrence: "once",
          timezone: "America/New_York",
        },
      ],
    })
  );
}

describe("observation-only autonomy endpoint", () => {
  it("appends decisions across a simulated module restart without losing history", async () => {
    await overdueReminder();
    vi.spyOn(console, "log").mockImplementation(() => {});
    await POST();
    const before = await readAutonomyLog();
    expect(before[0].event).toBe("autonomy.would_notify");
    vi.resetModules();
    const restarted = await import("@/app/api/autonomy/tick/route");
    const reader = await import("@/lib/autonomy/observation-log");
    expect(await reader.readAutonomyLog()).toEqual(before);
    expect((await restarted.POST()).status).toBe(200);
    const after = await reader.readAutonomyLog();
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after).toHaveLength(before.length * 2);
    expect(after.filter((entry) => entry.event === "autonomy.would_notify")).toHaveLength(2);
  });
  it("extracts a new recurring topic from the real persisted journal", async () => {
    await recordChatObservation("Building zephyrlattice", "session-a");
    await recordChatObservation("Zephyrlattice is blocked", "session-b");
    expect((await loadAutonomyEvidence()).topics).toContainEqual({
      topic: "zephyrlattice",
      keywords: ["zephyrlattice"],
    });
  });
  it("loads actual local evidence, logs would_notify, and persists without recording delivery", async () => {
    await overdueReminder();
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const response = await POST();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.observationOnly).toBe(true);
    const decision = body.decisions[0];
    expect(decision).toMatchObject({
      event: "autonomy.would_notify",
      bucket: "follow_up",
      topic: "review project",
      reasons: ["pressure gate passed"],
    });
    expect(decision.sourceIds[0]).toContain("test-reminder");
    expect(log).toHaveBeenCalledWith(JSON.stringify(decision));
    const state = await loadPressureState();
    expect(state.signals).toHaveLength(1);
    expect(state.contributions).toEqual([]);
    expect(state.lastSpokenAtMs).toBeUndefined();
    expect(state.energy).toBe(1);
    expect(body.delivered).toBe(0);
    expect(await drainUnreadAutonomyMessages()).toEqual([]);
    await POST();
    expect((await loadPressureState()).pressures).toEqual(state.pressures);
    expect(
      JSON.parse(await readFile(path.join(directory, "schedules.json"), "utf8")).items[0].active
    ).toBe(true);
  });
  it("delivers a message that passes the quality filter and discharges pressure", async () => {
    await overdueReminder();
    generateWithOllamaMock.mockImplementation(async () => ({
      content: "I noticed review project is still sitting there overdue — want to knock it out?",
    }));
    vi.spyOn(console, "log").mockImplementation(() => {});

    const body = await (await POST()).json();
    expect(body.observationOnly).toBe(false);
    expect(body.delivered).toBe(1);

    const log = await readAutonomyLog();
    expect(log.some((entry) => entry.event === "autonomy.delivered")).toBe(true);

    const state = await loadPressureState();
    expect(state.contributions).toHaveLength(1);
    expect(state.lastSpokenAtMs).toBe(Date.now());

    const outbox = await drainUnreadAutonomyMessages();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({
      topic: "review project",
      bucket: "follow_up",
      content: "I noticed review project is still sitting there overdue — want to knock it out?",
    });
  });
  it("retries generation once with the rejection reason before giving up", async () => {
    await overdueReminder();
    generateWithOllamaMock
      .mockImplementationOnce(async () => ({ content: "Hope you're doing well!" }))
      .mockImplementationOnce(async () => ({
        content: "I'm still thinking about that review project you haven't touched.",
      }));
    vi.spyOn(console, "log").mockImplementation(() => {});

    const body = await (await POST()).json();
    expect(body.delivered).toBe(1);
    expect(generateWithOllamaMock).toHaveBeenCalledTimes(2);
    const secondCallArgs = generateWithOllamaMock.mock.calls[1] as unknown as [
      { messages: { content: string }[] },
    ];
    expect(secondCallArgs[0].messages[0].content).toContain("Your last attempt was rejected");
  });
  it("does not suppress late at night: there is no fixed quiet-hours clock", async () => {
    vi.setSystemTime(new Date(2026, 8, 7, 23, 30));
    await overdueReminder();
    generateWithOllamaMock.mockImplementation(async () => ({
      content: "I noticed review project is still overdue, want a hand with it?",
    }));
    vi.spyOn(console, "log").mockImplementation(() => {});
    const body = await (await POST()).json();
    expect(body.decisions[0].pressure).toBeGreaterThan(body.decisions[0].threshold);
    expect(body.decisions[0].event).toBe("autonomy.would_notify");
    expect(body.decisions[0].reasons).not.toContain("quiet_hours");
  });
  it("dreams instead of delivering once the user has been away past the threshold", async () => {
    await recordChatObservation("Working on review project", "conversation-a");
    vi.setSystemTime(new Date(Date.now() + 8 * 60 * 60 * 1000));
    await overdueReminder();
    generateWithOllamaMock.mockImplementation(async () => ({
      content: "I keep circling back to review project, wondering how it's actually going.",
    }));
    vi.spyOn(console, "log").mockImplementation(() => {});

    const body = await (await POST()).json();
    expect(body.delivered).toBe(0);
    expect(body.dreamed).toBeGreaterThan(0);

    const log = await readAutonomyLog();
    expect(log.some((entry) => entry.event === "autonomy.dreamed")).toBe(true);
    expect(await drainUnreadAutonomyMessages()).toEqual([]);

    const state = await loadPressureState();
    expect(state.contributions.length).toBeGreaterThan(0);
  });
  it("round-trips busy state, dismissals and snoozes", async () => {
    const proposal = {
      bucket: "planning" as const,
      topic: "solen",
      contentKey: "test",
      relevance: 0.9,
      providesNewInfo: true,
    };
    const state = snoozePressureTopic(
      recordPressureDismissal(setUserBusy(await loadPressureState(), true), proposal),
      "planning",
      null,
      60000
    );
    await savePressureState(state);
    expect(await loadPressureState()).toEqual(state);
  });
  it("fails closed without overwriting a corrupted state file", async () => {
    const file = path.join(directory, "pressure-state.json");
    await writeFile(file, "{broken");
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await POST()).status).toBe(503);
    expect(await readFile(file, "utf8")).toBe("{broken");
    expect((await readAutonomyLog())[0]).toMatchObject({
      event: "autonomy.tick_failed",
      stage: "load_pressure_state",
      errorName: "SyntaxError",
    });
    await rm(file);
    expect((await POST()).status).toBe(200);
    expect((await readAutonomyLog()).at(-1)?.event).toBe("autonomy.tick_completed");
  });
  it("captures real observation timestamps and stable explicit conversation IDs", async () => {
    await recordChatObservation("Working on Solen", "conversation-a");
    const evidence = await loadAutonomyEvidence();
    expect(evidence.messages[0]).toMatchObject({
      conversationId: "conversation-a",
      createdAtMs: Date.now(),
      role: "user",
    });
    expect(evidence.reminders.lastInteractionAtMs).toBe(Date.now());
  });
});
