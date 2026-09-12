import { describe, expect, it } from "vitest";
import {
  evidenceKindForCandidate,
  memoryPersistenceKind,
  memorySourceForCandidate,
} from "@/lib/memory/persistence";
import type { ApprovedMemoryCandidate } from "@/lib/validation/memory";

function candidate(overrides: Partial<ApprovedMemoryCandidate>): ApprovedMemoryCandidate {
  return {
    id: "mem-test",
    tier: "long_term",
    statement: "User prefers direct answers.",
    category: "preference",
    confidence: 90,
    source: "inferred_fact",
    reason: "Durable preference.",
    autoSave: false,
    createdAt: "2026-09-02T12:00:00.000Z",
    ...overrides,
  };
}

describe("memory persistence mapping", () => {
  it("routes short-term memory to working context", () => {
    expect(memoryPersistenceKind(candidate({ tier: "short_term" }))).toBe("working_context");
  });

  it("routes episodic memory to episodes", () => {
    expect(memoryPersistenceKind(candidate({ tier: "episodic", source: "episode" }))).toBe(
      "episode"
    );
  });

  it("routes long-term memory to semantic memories", () => {
    expect(memoryPersistenceKind(candidate({ tier: "long_term" }))).toBe("semantic_memory");
  });

  it("marks explicit remember facts as user-sourced evidence", () => {
    const explicit = candidate({ source: "explicit_remember", autoSave: true });

    expect(memorySourceForCandidate(explicit)).toBe("user");
    expect(evidenceKindForCandidate(explicit)).toBe("user_statement");
  });

  it("marks approved inferred facts as assistant inference with explicit confirmation", () => {
    const inferred = candidate({ source: "inferred_fact", autoSave: false });

    expect(memorySourceForCandidate(inferred)).toBe("assistant_infer");
    expect(evidenceKindForCandidate(inferred)).toBe("explicit_confirmation");
  });
});
