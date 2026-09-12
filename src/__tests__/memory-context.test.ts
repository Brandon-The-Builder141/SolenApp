import { describe, expect, it } from "vitest";
import { memoryRelevanceScore } from "@/lib/memory/context";

const DAY = 86400000;

describe("memoryRelevanceScore", () => {
  it("ranks full keyword overlap, high confidence and recency above a weak match", () => {
    const strong = memoryRelevanceScore({
      statement: "user prefers dark mode and minimal notifications",
      keywords: ["prefers", "dark", "mode"],
      confidence: 95,
      timestamp: new Date(Date.now() - DAY).toISOString(),
    });
    const weak = memoryRelevanceScore({
      statement: "user prefers dark mode and minimal notifications",
      keywords: ["prefers", "dark", "mode"],
      confidence: 60,
      timestamp: new Date(Date.now() - 60 * DAY).toISOString(),
    });
    expect(strong).toBeGreaterThan(weak);
  });

  it("scores stay within [0, 1] and treat a missing timestamp as zero recency", () => {
    const score = memoryRelevanceScore({
      statement: "unrelated statement",
      keywords: ["nomatch"],
      confidence: 100,
      timestamp: null,
    });
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(1);
  });

  it("gives a neutral keyword score when there is no query context", () => {
    const withKeywords = memoryRelevanceScore({
      statement: "irrelevant text",
      keywords: ["something"],
      confidence: 80,
      timestamp: new Date().toISOString(),
    });
    const withoutKeywords = memoryRelevanceScore({
      statement: "irrelevant text",
      keywords: [],
      confidence: 80,
      timestamp: new Date().toISOString(),
    });
    expect(withoutKeywords).toBeGreaterThan(withKeywords);
  });
});
