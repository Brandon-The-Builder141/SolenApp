import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ingestPersistedMemoryCandidates,
  listPersistedLocalMemories,
  syncPersistedLocalMemories,
  updatePersistedLocalMemory,
} from "@/lib/memory/local-persistence";
import { classifyMemoryFromUserMessage } from "@/lib/memory/memory-classifier";
import { localMemoryContext, mergeMemoryCandidates } from "@/lib/memory/local-store";

const STORE_DIR = path.join(process.cwd(), ".solen-test", "local-memory-persistence");
const FIRST = new Date("2026-09-12T12:00:00.000Z");
const SECOND = new Date("2026-09-12T12:02:00.000Z");

beforeEach(async () => {
  process.env.SOLEN_MEMORY_STORE_DIR = STORE_DIR;
  await rm(STORE_DIR, { recursive: true, force: true });
});

afterEach(async () => {
  delete process.env.SOLEN_MEMORY_STORE_DIR;
  await rm(STORE_DIR, { recursive: true, force: true });
});

describe("local memory persistence", () => {
  it("persists an explicit remember request and reloads it from disk", async () => {
    const analysis = classifyMemoryFromUserMessage(
      "Remember this: my favorite color is teal.",
      FIRST
    );
    const saved = await ingestPersistedMemoryCandidates(analysis.candidates);

    expect(saved[0]).toMatchObject({ status: "saved", source: "explicit_remember" });
    expect((await listPersistedLocalMemories())[0].statement).toBe("My favorite color is teal.");
    expect(JSON.parse(await readFile(path.join(STORE_DIR, "memories.json"), "utf8"))).toMatchObject(
      {
        version: 1,
      }
    );
  });

  it("promotes repeated equivalent inferred preferences without duplicating them", () => {
    const first = classifyMemoryFromUserMessage("I like spicy ramen for dinner.", FIRST).candidates;
    const second = classifyMemoryFromUserMessage(
      "I really like spicy ramen for dinner.",
      SECOND
    ).candidates;

    const once = mergeMemoryCandidates([], first, FIRST.toISOString());
    const twice = mergeMemoryCandidates(once, second, SECOND.toISOString());

    expect(once[0].status).toBe("pending");
    expect(twice).toHaveLength(1);
    expect(twice[0]).toMatchObject({ status: "saved", evidenceCount: 2 });
  });

  it("keeps dismissed memories visible but excludes them from assistant context", async () => {
    const analysis = classifyMemoryFromUserMessage(
      "Remember this: I prefer direct answers.",
      FIRST
    );
    const [item] = await ingestPersistedMemoryCandidates(analysis.candidates);
    const dismissed = await updatePersistedLocalMemory({ id: item.id, action: "dismiss" });

    expect(dismissed[0].status).toBe("dismissed");
    expect(localMemoryContext(dismissed)).toEqual([]);
    expect((await listPersistedLocalMemories())[0].status).toBe("dismissed");
  });

  it("corrects and restores memories through the persisted store", async () => {
    const [item] = await ingestPersistedMemoryCandidates(
      classifyMemoryFromUserMessage("Remember this: I prefer tea.", FIRST).candidates
    );
    const corrected = await updatePersistedLocalMemory({
      id: item.id,
      action: "correct",
      statement: "I prefer coffee.",
    });
    expect(corrected[0]).toMatchObject({ status: "corrected", statement: "I prefer coffee." });

    await updatePersistedLocalMemory({ id: item.id, action: "dismiss" });
    const restored = await updatePersistedLocalMemory({ id: item.id, action: "restore" });
    expect(restored[0]).toMatchObject({ status: "saved", dismissedAt: null });
  });

  it("retains concurrent writes and does not cap migrated memories", async () => {
    const candidates = Array.from(
      { length: 125 },
      (_, index) =>
        classifyMemoryFromUserMessage(`Remember this: durable fact number ${index}.`, FIRST)
          .candidates[0]
    );
    const imported = mergeMemoryCandidates([], candidates, FIRST.toISOString());
    await syncPersistedLocalMemories(imported);

    const [one, two] = await Promise.all([
      ingestPersistedMemoryCandidates(
        classifyMemoryFromUserMessage("Remember this: concurrent fact alpha.", SECOND).candidates
      ),
      ingestPersistedMemoryCandidates(
        classifyMemoryFromUserMessage("Remember this: concurrent fact beta.", SECOND).candidates
      ),
    ]);

    expect(one.length).toBeGreaterThanOrEqual(126);
    expect(two.length).toBeGreaterThanOrEqual(126);
    const final = await listPersistedLocalMemories();
    expect(final).toHaveLength(127);
    expect(final.some((item) => item.statement.includes("alpha"))).toBe(true);
    expect(final.some((item) => item.statement.includes("beta"))).toBe(true);
  });

  it("auto-archives a stale unreviewed episodic memory when the store is read", async () => {
    const analysis = classifyMemoryFromUserMessage(
      "Yesterday I finished the migration script.",
      FIRST
    );
    const [item] = await ingestPersistedMemoryCandidates(analysis.candidates);
    expect(item).toMatchObject({ tier: "episodic", status: "pending" });

    const stillPending = await listPersistedLocalMemories();
    expect(stillPending[0].status).toBe("pending");

    await mkdir(STORE_DIR, { recursive: true });
    const raw = JSON.parse(await readFile(path.join(STORE_DIR, "memories.json"), "utf8"));
    raw.items[0].createdAt = new Date(
      new Date(FIRST).getTime() - 15 * 24 * 60 * 60 * 1000
    ).toISOString();
    await writeFile(path.join(STORE_DIR, "memories.json"), JSON.stringify(raw), "utf8");

    const archived = await listPersistedLocalMemories();
    expect(archived[0].status).toBe("dismissed");
    expect(archived[0].reason).toContain("Auto-archived");
  });

  it("rejects malformed persisted data instead of overwriting it", async () => {
    await mkdir(STORE_DIR, { recursive: true });
    await writeFile(path.join(STORE_DIR, "memories.json"), '{"version":1,"items":[{}]}', "utf8");

    await expect(listPersistedLocalMemories()).rejects.toThrow();
    await expect(
      ingestPersistedMemoryCandidates(
        classifyMemoryFromUserMessage("Remember this: do not overwrite corruption.", FIRST)
          .candidates
      )
    ).rejects.toThrow();
    expect(await readFile(path.join(STORE_DIR, "memories.json"), "utf8")).toContain('"items":[{}]');
  });
});
