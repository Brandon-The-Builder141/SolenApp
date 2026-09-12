import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { detectAssistantToolIntent, executeAssistantTool } from "@/lib/tools/assistant-tools";
import { GET } from "@/app/api/schedules/route";
import { generateAssistantReply } from "@/lib/ai/assistant";

const STORE_DIR = path.join(process.cwd(), ".solen-test", "assistant-tools-schedules");
const ORIGINAL_ENV = { ...process.env };

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-09-05T12:00:00.000Z"));
  process.env.SOLEN_SCHEDULE_STORE_DIR = STORE_DIR;
  await mkdir(STORE_DIR, { recursive: true });
});

afterEach(async () => {
  vi.useRealTimers();
  process.env = { ...ORIGINAL_ENV };
  await rm(STORE_DIR, { recursive: true, force: true });
});

describe("assistant tools", () => {
  it("answers the reported active-reminders question from storage, not invented history", async () => {
    const reply = await generateAssistantReply({
      messages: [{ role: "assistant", content: "We discussed the Smith project yesterday." },
        { role: "user", content: "Alright, what are your active reminders?" }],
      providerAllowed: true, preferredProvider: "openai",
    });
    expect(reply.mode).toBe("tool");
    expect(reply.content).toBe("Nothing scheduled.");
    expect(reply.toolExecutions?.[0]).toMatchObject({ name: "schedule_list", ok: true });
  });
  it("confirms a chat reminder only after saving it to the Settings store", async () => {
    const reply = await generateAssistantReply({
      messages: [{ role: "user", content: "Remind me to take a break in an hour" }],
      providerAllowed: true,
    });
    expect(reply.mode).toBe("tool");
    expect(reply.content).toContain("Scheduled");
    const data = await (await GET()).json();
    expect(data.schedules[0]).toMatchObject({ title: "take a break", active: true });
    const list = await generateAssistantReply({ messages: [{ role: "user", content: "What are my active reminders?" }], providerAllowed: true });
    expect(list.content).toContain("take a break");
    expect(list.content).not.toContain("Smith");
  });
  it("asks for a supported time instead of pretending an unparsed reminder was saved", async () => {
    const reply = await generateAssistantReply({ messages: [{ role: "user", content: "Remind me to call tomorrow afternoon" }], providerAllowed: true });
    expect(reply.mode).toBe("tool");
    expect(reply.content).toContain("haven't changed any reminders");
    expect((await (await GET()).json()).schedules).toHaveLength(0);
  });
  it("reports failure instead of success when the reminder cannot be saved", async () => {
    process.env.SOLEN_SCHEDULE_STORE_DIR = path.join(STORE_DIR, "schedules.json", "invalid-child");
    const { writeFile } = await import("node:fs/promises");
    await writeFile(path.join(STORE_DIR, "schedules.json"), "{}");
    const reply = await generateAssistantReply({ messages: [{ role: "user", content: "Remind me to take a break in an hour" }], providerAllowed: true });
    expect(reply.content).toContain("couldn't complete");
    expect(reply.toolExecutions?.[0].ok).toBe(false);
  });
  it.each([
    ["Set a timer for 10 minutes", "10 minutes timer"],
    ["Start a 5-minute timer for tea", "tea"],
    ["By the way, set a timer for half an hour", "0.5 hour timer"],
  ])("keeps chat timer active in Settings until firing: %s", async (content, title) => {
    const intent = detectAssistantToolIntent([{ role: "user", content }]);
    expect(intent?.name).toBe("schedule_add");
    await executeAssistantTool(intent!);
    const before = await (await GET()).json();
    expect(before.schedules).toHaveLength(1);
    expect(before.schedules[0]).toMatchObject({ title, active: true });
    vi.setSystemTime(before.schedules[0].nextFireAtMs - 1);
    await executeAssistantTool({ name: "schedule_fire_due" });
    expect((await (await GET()).json()).schedules).toHaveLength(1);
    vi.setSystemTime(before.schedules[0].nextFireAtMs);
    await executeAssistantTool({ name: "schedule_fire_due" });
    expect((await (await GET()).json()).schedules).toHaveLength(0);
  });
  it("does not start a timer when asked not to", () => {
    expect(detectAssistantToolIntent([{ role: "user", content: "Don't start a timer for 10 minutes" }])).toBeNull();
  });
  it("does not create a reminder when asked not to", () => {
    expect(detectAssistantToolIntent([{ role: "user", content: "Don't remind me to smoke in an hour" }])).toBeNull();
  });
  it.each([
    ["Alright, set a reminder for 3 minutes to go smoke.", "go smoke", "3 minutes"],
    ["Set a reminder for three minutes to go smoke", "go smoke", "3 minutes"],
    ["Remind me in 3 minutes to go smoke", "go smoke", "3 minutes"],
    ["Set a reminder to go smoke for 3 minutes", "go smoke", "3 minutes"],
    ["Set a reminder for laundry in 10 minutes", "laundry", "10 minutes"],
    ["I need a reminder to go smoke in an hour", "go smoke", "1 hour"],
    ["By the way, remind me to take a break in half an hour", "take a break", "0.5 hour"],
    ["Set a reminder to check my files in two hours", "check my files", "2 hours"],
  ])(
    "saves conversational request in the Settings schedule list: %s",
    async (content, title, when) => {
      const intent = detectAssistantToolIntent([
        { role: "user", content: "Yo, how's it going?" },
        { role: "assistant", content: "Not much. What's up?" },
        { role: "user", content },
      ]);
      expect(intent).toEqual({ name: "schedule_add", title, when, recurrence: undefined });
      await executeAssistantTool(intent!);
      const data = await (await GET()).json();
      expect(data.schedules).toHaveLength(1);
      expect(data.schedules[0]).toMatchObject({ title, active: true });
      expect(data.schedules[0].nextFireAtMs).toBeGreaterThan(Date.now());
    }
  );
  it("detects Tavily web search without confusing file search", () => {
    expect(
      detectAssistantToolIntent([{ role: "user", content: "search web for latest Ollama docs" }])
    ).toEqual({ name: "web_search", query: "latest Ollama docs" });

    expect(
      detectAssistantToolIntent([{ role: "user", content: "search for Button in files" }])
    ).toBeNull();
  });

  it("detects current-info questions as web search", () => {
    expect(
      detectAssistantToolIntent([{ role: "user", content: "what is the latest Ollama release?" }])
    ).toEqual({ name: "web_search", query: "what is the latest Ollama release" });
  });

  it("does not route local project questions to web search", () => {
    expect(
      detectAssistantToolIntent([
        { role: "user", content: "what is the latest change in the README?" },
      ])
    ).toBeNull();

    expect(
      detectAssistantToolIntent([{ role: "user", content: "look up Button in the files" }])
    ).toBeNull();
  });

  it("detects schedule list and cancel requests", () => {
    expect(
      detectAssistantToolIntent([{ role: "user", content: "what reminders are scheduled?" }])
    ).toEqual({ name: "schedule_list" });

    expect(
      detectAssistantToolIntent([{ role: "user", content: "cancel reminder laundry" }])
    ).toEqual({ name: "schedule_cancel", target: "laundry" });
  });

  it("creates and lists local schedules", async () => {
    const created = await executeAssistantTool({
      name: "schedule_add",
      title: "take meds",
      when: "+30m",
      recurrence: "once",
    });

    expect(created.ok).toBe(true);
    expect(created.summary).toContain("Scheduled");

    const listed = await executeAssistantTool({ name: "schedule_list" });
    expect(listed.content).toMatch(/take meds|Nothing scheduled/);
  });

  it("fires due local schedules once", async () => {
    await executeAssistantTool({
      name: "schedule_add",
      title: "stand up",
      when: "+1m",
      recurrence: "once",
    });

    vi.setSystemTime(new Date("2026-09-05T12:02:00.000Z"));
    const fired = await executeAssistantTool({ name: "schedule_fire_due" });
    const firedAgain = await executeAssistantTool({ name: "schedule_fire_due" });

    expect(fired.summary).toContain("Fired 1");
    expect(firedAgain.summary).toBe("No reminders were due.");
  });

  it("returns a clean unavailable result for Tavily without a key", async () => {
    delete process.env.TAVILY_API_KEY;

    const result = await executeAssistantTool({ name: "web_search", query: "Solen" });

    expect(result.ok).toBe(false);
    expect(result.summary).toBe("TAVILY_API_KEY is not configured.");
  });
});
