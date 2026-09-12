import { describe, expect, it } from "vitest";
import { extractConversationTopics } from "@/lib/autonomy/topic-extraction";
import {
  adaptRepeatedUnresolvedSignals,
  type ConversationEvidence,
} from "@/lib/autonomy/signal-adapters";

const now = 1800000000000;
function messages(texts: string[]): ConversationEvidence[] {
  return texts.map((content, i) => ({
    id: `m${i}`,
    conversationId: `c${i}`,
    role: "user",
    content,
    createdAtMs: now - (texts.length - i) * 86400000,
  }));
}
describe("open-ended lexical topics", () => {
  it("does not turn the observed conversational filler into concern proposals", () => {
    const history = messages([
      "I'm gonna work on this a little bit here",
      "Still here, gonna try a little bit of planning",
      "Gonna finish this little bit here",
    ]);
    const topics = extractConversationTopics(history, now);
    expect(topics).toEqual([]);
    expect(adaptRepeatedUnresolvedSignals(history, topics, now)).toEqual([]);
  });
  it("filters filler without losing an arbitrary real subject alongside it", () => {
    const history = messages([
      "Gonna work on zephyrlattice a little bit here",
      "The zephyrlattice is still blocked here",
      "Gonna finish zephyrlattice",
    ]);
    expect(extractConversationTopics(history, now)).toEqual([{ topic: "zephyrlattice", keywords: ["zephyrlattice"] }]);
  });
  it("tracks an arbitrary new topic without a vocabulary entry and feeds the concern adapter", () => {
    const history = messages([
      "Building a zephyrlattice",
      "Still working on zephyrlattice",
      "The zephyrlattice is blocked",
    ]);
    const topics = extractConversationTopics(history, now);
    expect(topics).toContainEqual({ topic: "zephyrlattice", keywords: ["zephyrlattice"] });
    expect(adaptRepeatedUnresolvedSignals(history, topics, now)[0]).toMatchObject({
      signal: { bucket: "concern", topic: "zephyrlattice" },
      evidence: { sourceIds: ["m0", "m1", "m2"] },
    });
  });
  it("matches changed descriptions of the same topic across conversations and restarts", () => {
    const history = messages([
      "Working on the lottery thing",
      "Building the lottery platform",
      "Lottery is still blocked",
    ]);
    const topics = extractConversationTopics(history, now);
    expect(topics).toEqual([{ topic: "lottery", keywords: ["lottery"] }]);
    expect(extractConversationTopics(JSON.parse(JSON.stringify(history)), now)).toEqual(topics);
  });
  it("does not promote a one-off, repeated words within one message, or assistant inventions", () => {
    const history = messages(["Building a zephyrlattice zephyrlattice", "Working on something"]);
    history.push({ ...history[0], id: "assistant", role: "assistant" });
    expect(extractConversationTopics(history, now)).toEqual([]);
  });
  it("shares plural variants but keeps unrelated significant terms separate", () => {
    expect(
      extractConversationTopics(
        messages([
          "Building telescope",
          "The telescopes are blocked",
          "Building violin",
          "The violin is stuck",
        ]),
        now
      )
    ).toEqual([
      { topic: "telescope", keywords: ["telescope", "telescopes"] },
      { topic: "violin", keywords: ["violin"] },
    ]);
  });
  it("a resolved extracted topic does not generate unresolved pressure", () => {
    const history = messages([
      "Building a zephyrlattice",
      "Still working on zephyrlattice",
      "Zephyrlattice is completed",
    ]);
    expect(
      adaptRepeatedUnresolvedSignals(history, extractConversationTopics(history, now), now)
    ).toEqual([]);
  });
});
