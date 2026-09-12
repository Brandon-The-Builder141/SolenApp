import { describe, expect, it, vi } from "vitest";
import {
  filterDreamThought,
  generateDreamThought,
  type DreamContext,
} from "@/lib/autonomy/dream-generator";

const context: DreamContext = {
  topic: "review project",
  bucket: "follow_up",
  evidenceReason: "reminder overdue by more than a day",
  recentUserMessages: ["I need to finish the review project this week"],
};

describe("filterDreamThought", () => {
  it("accepts a short, unpolished private reflection", () => {
    expect(filterDreamThought("Wonder if the review project is stuck on something small.")).toEqual(
      { ok: true }
    );
  });

  it("is looser than the outreach filter: generic phrasing and no topic overlap are fine", () => {
    expect(filterDreamThought("Just thinking about how things have been going lately.")).toEqual({
      ok: true,
    });
  });

  it("rejects text that is too short", () => {
    expect(filterDreamThought("Hm.")).toMatchObject({ ok: false });
  });

  it("rejects third-person self-reference", () => {
    expect(filterDreamThought("Solen wonders about the review project.")).toMatchObject({
      ok: false,
      reason: expect.stringContaining("third person"),
    });
  });
});

describe("generateDreamThought", () => {
  it("returns the first attempt when it passes the looser filter", async () => {
    const generate = vi.fn(async () => ({ content: "Still turning the review project over." }));
    const result = await generateDreamThought(context, { generate });
    expect(result).toBe("Still turning the review project over.");
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("retries once with the rejection reason, then gives up after two failures", async () => {
    const generate = vi.fn(async () => ({ content: "No." }));
    const result = await generateDreamThought(context, { generate });
    expect(result).toBeNull();
    expect(generate).toHaveBeenCalledTimes(2);
  });
});
