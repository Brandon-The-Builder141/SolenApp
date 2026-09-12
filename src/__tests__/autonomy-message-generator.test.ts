import { describe, expect, it, vi } from "vitest";
import {
  filterProactiveMessage,
  generateProactiveMessage,
  type ProactiveMessageContext,
} from "@/lib/autonomy/message-generator";

const context: ProactiveMessageContext = {
  topic: "review project",
  bucket: "follow_up",
  evidenceReason: "reminder overdue by more than a day",
  recentUserMessages: ["I need to finish the review project this week"],
};

describe("filterProactiveMessage", () => {
  it("accepts a specific, first-person, topic-grounded message", () => {
    expect(
      filterProactiveMessage(
        "I noticed review project is still sitting there overdue — want to knock it out?",
        context
      )
    ).toEqual({ ok: true });
  });

  it("rejects messages that are too short", () => {
    expect(filterProactiveMessage("Hey!", context)).toMatchObject({ ok: false });
  });

  it("rejects generic filler openers", () => {
    expect(
      filterProactiveMessage("I just wanted to check in, hope you're doing well!", context)
    ).toMatchObject({ ok: false, reason: expect.stringContaining("generic") });
  });

  it("rejects messages with no first-person voice", () => {
    expect(
      filterProactiveMessage("The user should really finish that review project.", context)
    ).toMatchObject({ ok: false, reason: expect.stringContaining("first person") });
  });

  it("rejects third-person self-reference", () => {
    expect(
      filterProactiveMessage("I think Solen should remind you about the review project.", context)
    ).toMatchObject({ ok: false, reason: expect.stringContaining("third person") });
  });

  it("rejects messages unmoored from the topic or recent conversation", () => {
    expect(
      filterProactiveMessage("I love spending my afternoons painting miniature figures.", context)
    ).toMatchObject({ ok: false, reason: expect.stringContaining("overlap") });
  });

  it("allows overlap via recent conversation even without a topic-word match", () => {
    expect(
      filterProactiveMessage("I know you mentioned finishing that this week, still on your plate?", {
        ...context,
        topic: "xyzzy",
      })
    ).toEqual({ ok: true });
  });
});

describe("generateProactiveMessage", () => {
  it("returns the first attempt when it passes the filter", async () => {
    const generate = vi.fn(async () => ({
      content: "I noticed review project is still overdue, want a hand with it?",
    }));
    const result = await generateProactiveMessage(context, { generate });
    expect(result).toBe("I noticed review project is still overdue, want a hand with it?");
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("retries once with the rejection reason, then returns the improved attempt", async () => {
    const generate = vi
      .fn()
      .mockResolvedValueOnce({ content: "Just checking in!" })
      .mockResolvedValueOnce({
        content: "I keep coming back to review project — still overdue on your end?",
      });
    const result = await generateProactiveMessage(context, { generate });
    expect(result).toBe("I keep coming back to review project — still overdue on your end?");
    expect(generate).toHaveBeenCalledTimes(2);
    expect(generate.mock.calls[1][0][0].content).toContain("Your last attempt was rejected");
  });

  it("gives up after two failed attempts and returns null", async () => {
    const generate = vi.fn(async () => ({ content: "Just checking in!" }));
    const result = await generateProactiveMessage(context, { generate });
    expect(result).toBeNull();
    expect(generate).toHaveBeenCalledTimes(2);
  });
});
