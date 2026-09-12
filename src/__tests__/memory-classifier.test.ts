import { describe, expect, it } from "vitest";
import { classifyMemoryFromUserMessage } from "@/lib/memory/memory-classifier";

const NOW = new Date("2026-09-02T12:00:00.000Z");

describe("memory classifier", () => {
  it("keeps explicit remember requests as long-term memory", () => {
    const result = classifyMemoryFromUserMessage("Remember this: I prefer direct answers.", NOW);

    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]).toMatchObject({
      tier: "long_term",
      source: "explicit_remember",
      confidence: 100,
      autoSave: true,
      category: "preference",
    });
    expect(result.candidates[0].statement).toBe("I prefer direct answers.");
  });

  it("suggests durable facts for review instead of silently storing them", () => {
    const result = classifyMemoryFromUserMessage("I like spicy ramen for dinner.", NOW);

    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]).toMatchObject({
      tier: "long_term",
      source: "inferred_fact",
      autoSave: false,
      category: "food",
    });
  });

  it("quietly saves communication style preferences", () => {
    const result = classifyMemoryFromUserMessage(
      "Solen should keep replies short and talk to me like a real friend.",
      NOW
    );

    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]).toMatchObject({
      tier: "long_term",
      source: "inferred_fact",
      autoSave: true,
      category: "preference",
    });
  });

  it("classifies meaningful past events as episodic memory", () => {
    const result = classifyMemoryFromUserMessage("Yesterday I finished the garage cleanup.", NOW);

    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]).toMatchObject({
      tier: "episodic",
      source: "episode",
      autoSave: false,
    });
  });

  it("holds temporary plans as short-term memory", () => {
    const result = classifyMemoryFromUserMessage("I need to call the dentist today.", NOW);

    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]).toMatchObject({
      tier: "short_term",
      source: "working_context",
      autoSave: true,
    });
  });

  it("does not treat temporary emotional context as identity", () => {
    const result = classifyMemoryFromUserMessage(
      "I'm overwhelmed and need help sorting today.",
      NOW
    );

    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]).toMatchObject({
      tier: "short_term",
      category: "other",
    });
  });

  it("ignores vague commands that are not memory facts", () => {
    const result = classifyMemoryFromUserMessage("Help me plan today.", NOW);

    expect(result.candidates).toHaveLength(0);
    expect(result.rejected).toHaveLength(0);
  });

  it("does not mistake a memory question for an explicit remember command", () => {
    const result = classifyMemoryFromUserMessage("What do you remember about me?", NOW);

    expect(result.candidates).toHaveLength(0);
  });

  it("does not duplicate reminder requests into short-term memory", () => {
    const result = classifyMemoryFromUserMessage(
      "Set me a timer for two minutes because I need to go outside.",
      NOW
    );

    expect(result.candidates).toHaveLength(0);
  });

  it("does not turn an incidental phrase in a long conversation into a giant memory", () => {
    const result = classifyMemoryFromUserMessage(
      `I like what you said, but this is a long conversation about several unrelated things. ${"More unrelated context. ".repeat(20)}`,
      NOW
    );

    expect(result.candidates).toHaveLength(0);
  });

  it("rejects secrets even when phrased as remember requests", () => {
    const result = classifyMemoryFromUserMessage("Remember my password is hunter2.", NOW);

    expect(result.candidates).toHaveLength(0);
    expect(result.rejected[0].reason).toContain("Sensitive credentials");
  });
});
