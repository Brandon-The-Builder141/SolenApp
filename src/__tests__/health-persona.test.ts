import { expect, it } from "vitest";
import { buildSolenSystemPrompt } from "@/lib/ai/solen-persona";

it("requires helpful general health answers rather than repeated blanket refusals", () => {
  const prompt = buildSolenSystemPrompt();
  expect(prompt).toContain("Health questions deserve useful answers");
  expect(prompt).toContain("reassess the actual question");
  expect(prompt).toContain("answer the food-and-drink question");
});
it("retains medical limits, withdrawal clarification and urgent escalation", () => {
  const prompt = buildSolenSystemPrompt();
  expect(prompt).toContain("cannot diagnose or prescribe");
  expect(prompt).toContain("ask what substance");
  expect(prompt).toContain("avoid personalized detox, taper schedules, medication doses");
  expect(prompt).toContain("immediate emergency help");
  expect(prompt).toContain("Keep warnings proportionate");
});
