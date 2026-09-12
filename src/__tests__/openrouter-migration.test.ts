import { expect, it } from "vitest";
import { normalizeOpenRouterModel, OPENROUTER_FREE_MODELS } from "@/lib/ai/model-options";
import { assistantRequestSchema } from "@/lib/validation/assistant";

it("migrates a retired saved model without accepting arbitrary or paid models", () => {
  expect(normalizeOpenRouterModel("minimax/minimax-m3:free")).toBe("openrouter/free");
  expect(OPENROUTER_FREE_MODELS.some((model) => model.id === "minimax/minimax-m3:free")).toBe(false);
  const request = { messages: [{ role: "user", content: "hello" }], preferredProvider: "openrouter", preferredModel: "minimax/minimax-m3:free" };
  expect(assistantRequestSchema.parse(request).preferredModel).toBe("openrouter/free");
  expect(assistantRequestSchema.safeParse({ ...request, preferredModel: "unapproved/paid-model" }).success).toBe(false);
});
