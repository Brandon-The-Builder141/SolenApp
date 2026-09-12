import { describe, expect, it } from "vitest";
import {
  archiveStaleEpisodicMemories,
  localMemoryContext,
  parseLocalMemoryItems,
  type LocalMemoryItem,
} from "@/lib/memory/local-store";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 8, 12);

function episodicItem(overrides: Partial<LocalMemoryItem> = {}): LocalMemoryItem {
  return {
    id: "mem-episode",
    tier: "episodic",
    statement: "Went to the dentist yesterday.",
    category: "event",
    confidence: 72,
    source: "episode",
    reason: "This sounds like something that happened, not a permanent fact.",
    autoSave: false,
    createdAt: new Date(NOW - 15 * DAY).toISOString(),
    status: "pending",
    savedAt: null,
    dismissedAt: null,
    ...overrides,
  };
}

describe("local memory store", () => {
  it("parses valid local memory items and rejects malformed rows", () => {
    const parsed = parseLocalMemoryItems(
      JSON.stringify([
        {
          id: "mem-1",
          tier: "long_term",
          statement: "User prefers direct answers.",
          category: "preference",
          confidence: 100,
          source: "explicit_remember",
          reason: "User explicitly asked.",
          autoSave: true,
          createdAt: "2026-09-02T12:00:00.000Z",
          status: "saved",
          savedAt: "2026-09-02T12:00:00.000Z",
          dismissedAt: null,
        },
        { id: "broken", status: "saved" },
      ])
    );

    expect(parsed).toHaveLength(1);
    expect(parsed[0].statement).toBe("User prefers direct answers.");
  });

  it("normalizes old temporary emotional memories away from identity", () => {
    const parsed = parseLocalMemoryItems(
      JSON.stringify([
        {
          id: "mem-old",
          tier: "short_term",
          statement: "I'm overwhelmed and need help sorting today.",
          category: "identity",
          confidence: 64,
          source: "working_context",
          reason: "Old classifier output.",
          autoSave: true,
          createdAt: "2026-09-02T12:00:00.000Z",
          status: "saved",
          savedAt: "2026-09-02T12:00:00.000Z",
          dismissedAt: null,
        },
      ])
    );

    expect(parsed[0].category).toBe("other");
  });

  it("only exposes saved memories as assistant context", () => {
    const context = localMemoryContext([
      {
        id: "mem-1",
        tier: "long_term",
        statement: "User prefers direct answers.",
        category: "preference",
        confidence: 100,
        source: "explicit_remember",
        reason: "User explicitly asked.",
        autoSave: true,
        createdAt: "2026-09-02T12:00:00.000Z",
        status: "saved",
        savedAt: "2026-09-02T12:00:00.000Z",
        dismissedAt: null,
      },
      {
        id: "mem-3",
        tier: "long_term",
        statement: "User prefers natural short replies.",
        category: "preference",
        confidence: 90,
        source: "inferred_fact",
        reason: "Corrected from memory review.",
        autoSave: true,
        createdAt: "2026-09-02T12:02:00.000Z",
        status: "corrected",
        savedAt: "2026-09-02T12:03:00.000Z",
        dismissedAt: null,
      },
      {
        id: "mem-2",
        tier: "long_term",
        statement: "User might like ramen.",
        category: "food",
        confidence: 70,
        source: "inferred_fact",
        reason: "Needs review.",
        autoSave: false,
        createdAt: "2026-09-02T12:01:00.000Z",
        status: "pending",
        savedAt: null,
        dismissedAt: null,
      },
    ]);

    expect(context).toEqual([
      "Long-term: User prefers natural short replies.",
      "Long-term: User prefers direct answers.",
    ]);
  });

  it("expires old short-term context without deleting its history", () => {
    const raw = JSON.stringify([
      {
        id: "mem-short",
        tier: "short_term",
        statement: "Call the dentist today.",
        category: "fact",
        confidence: 64,
        source: "working_context",
        reason: "Useful right now.",
        autoSave: true,
        createdAt: "2026-09-01T12:00:00.000Z",
        status: "saved",
        savedAt: "2026-09-01T12:00:00.000Z",
        dismissedAt: null,
      },
    ]);
    const items = parseLocalMemoryItems(raw);

    expect(items).toHaveLength(1);
    expect(localMemoryContext(items, 10, new Date("2026-09-05T12:00:00.000Z").getTime())).toEqual(
      []
    );
  });
});

describe("archiveStaleEpisodicMemories", () => {
  it("auto-dismisses episodic items pending for 14+ days, leaving a restorable reason", () => {
    const items = [episodicItem()];
    const result = archiveStaleEpisodicMemories(items, NOW);

    expect(result.archivedCount).toBe(1);
    expect(result.items[0]).toMatchObject({
      status: "dismissed",
      dismissedAt: new Date(NOW).toISOString(),
    });
    expect(result.items[0].reason).toContain("Auto-archived");
  });

  it("leaves recent pending episodic items untouched", () => {
    const items = [episodicItem({ createdAt: new Date(NOW - 3 * DAY).toISOString() })];
    const result = archiveStaleEpisodicMemories(items, NOW);

    expect(result.archivedCount).toBe(0);
    expect(result.items).toBe(items);
    expect(result.items[0].status).toBe("pending");
  });

  it("never touches non-episodic tiers or non-pending statuses", () => {
    const items = [
      episodicItem({ tier: "long_term" }),
      episodicItem({ status: "saved" }),
      episodicItem({ status: "dismissed" }),
    ];
    const result = archiveStaleEpisodicMemories(items, NOW);

    expect(result.archivedCount).toBe(0);
    expect(result.items).toEqual(items);
  });

  it("only rewrites the array when something was actually archived", () => {
    const untouched = [episodicItem({ status: "saved" })];
    expect(archiveStaleEpisodicMemories(untouched, NOW).items).toBe(untouched);

    const stale = [episodicItem(), episodicItem({ id: "mem-episode-2" })];
    const archived = archiveStaleEpisodicMemories(stale, NOW);
    expect(archived.items).not.toBe(stale);
    expect(archived.archivedCount).toBe(2);
  });
});
