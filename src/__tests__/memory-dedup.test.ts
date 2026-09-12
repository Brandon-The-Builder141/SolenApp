import { describe, expect, it } from "vitest";
import { prepareSemanticMemoryWrite, type ExistingSemanticMemory } from "@/lib/memory/dedup";

const existing: ExistingSemanticMemory[] = [
  { id: "mem-1", statement: "User prefers dark mode.", category: "preference", confidence: 80 },
  { id: "mem-2", statement: "User's dog is named Biscuit.", category: "relationship", confidence: 90 },
];

describe("prepareSemanticMemoryWrite", () => {
  it("skips an exact duplicate within the same category", () => {
    const decision = prepareSemanticMemoryWrite(existing, "User prefers dark mode.", "preference");
    expect(decision.action).toBe("skip");
    expect(decision.matchId).toBe("mem-1");
    expect(decision.similarity).toBe(1);
  });

  it("skips a case/whitespace-insensitive exact duplicate", () => {
    const decision = prepareSemanticMemoryWrite(
      existing,
      "  user prefers dark mode.  ",
      "preference"
    );
    expect(decision.action).toBe("skip");
    expect(decision.matchId).toBe("mem-1");
  });

  it("merges a highly similar statement in the same category, keeping the more specific text", () => {
    const decision = prepareSemanticMemoryWrite(
      existing,
      "User really prefers dark mode.",
      "preference"
    );
    expect(decision.action).toBe("merge");
    expect(decision.matchId).toBe("mem-1");
    expect(decision.mergedStatement).toBe("User really prefers dark mode.");
  });

  it("keeps the existing statement when the incoming one is a strict subset", () => {
    const decision = prepareSemanticMemoryWrite(existing, "User prefers dark mode", "preference");
    expect(decision.action).toBe("merge");
    expect(decision.mergedStatement).toBe("User prefers dark mode.");
  });

  it("never merges across categories even with high lexical overlap", () => {
    const decision = prepareSemanticMemoryWrite(
      existing,
      "User prefers dark mode.",
      "identity"
    );
    expect(decision.action).toBe("save");
  });

  it("saves a genuinely new statement with low similarity", () => {
    const decision = prepareSemanticMemoryWrite(
      existing,
      "User is learning to play guitar.",
      "goal"
    );
    expect(decision.action).toBe("save");
    expect(decision.similarity).toBe(0);
  });
});
