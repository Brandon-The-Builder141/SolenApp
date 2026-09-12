import { describe, expect, it } from "vitest";
import { analyzeConversationMode, conversationModeContext } from "@/lib/conversation/mode";

describe("conversation mode detector", () => {
  it("classifies casual greetings without turning them into tasks", () => {
    const result = analyzeConversationMode([{ role: "user", content: "yo what's up" }]);

    expect(result.mode).toBe("casual");
    expect(result.instruction).toContain("Do not turn the greeting into a task");
  });

  it("classifies stress as venting before advice", () => {
    const result = analyzeConversationMode([{ role: "user", content: "dude I'm exhausted" }]);

    expect(result.mode).toBe("venting");
    expect(result.instruction).toContain("Do not jump into therapy");
  });

  it("classifies practical planning separately from casual chat", () => {
    const result = analyzeConversationMode([{ role: "user", content: "help me plan dinner" }]);

    expect(result.mode).toBe("planning");
    expect(result.instruction).toContain("start small");
  });

  it("returns private prompt context for the model", () => {
    expect(conversationModeContext([{ role: "user", content: "should I buy this?" }])).toContain(
      "Conversation mode: decision"
    );
  });
});
