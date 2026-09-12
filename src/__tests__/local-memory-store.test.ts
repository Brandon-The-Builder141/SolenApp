import { describe, expect, it } from "vitest";
import { localMemoryContext, parseLocalMemoryItems } from "@/lib/memory/local-store";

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
