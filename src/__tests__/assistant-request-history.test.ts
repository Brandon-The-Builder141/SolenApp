import { expect, it } from "vitest";
import { assistantRequestMessages, assistantRequestSchema, type AssistantMessage } from "@/lib/validation/assistant";

it("sends a valid recent window from a long chat without losing the latest reminder or changing history", () => {
  const history: AssistantMessage[] = Array.from({ length: 60 }, (_, i) => ({
    role: i % 2 ? "assistant" : "user", content: `Message ${i}`,
  }));
  history.push({ role: "user", content: "Set a reminder for 3 minutes to go smoke." });
  const before = structuredClone(history);
  const messages = assistantRequestMessages(history);
  expect(messages).toHaveLength(24);
  expect(messages.at(-1)).toEqual(history.at(-1));
  expect(assistantRequestSchema.safeParse({ messages }).success).toBe(true);
  expect(history).toEqual(before);
});

it("bounds oversized historical answers but never silently truncates the newest command", () => {
  const messages = assistantRequestMessages([
    { role: "assistant", content: "x".repeat(6000) },
    { role: "user", content: "What did we decide?" },
  ]);
  expect(messages[0].content).toHaveLength(4000);
  expect(assistantRequestSchema.safeParse({ messages }).success).toBe(true);
  const oversized = assistantRequestMessages([{ role: "user", content: "x".repeat(4001) }]);
  expect(oversized[0].content).toHaveLength(4001);
  expect(assistantRequestSchema.safeParse({ messages: oversized }).success).toBe(false);
});
