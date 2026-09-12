import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  getCostSnapshot,
  getModelPricing,
  recordUsageEvent,
  setModelPricing,
} from "@/lib/ai/cost-tracking";

let directory: string;
const previous = process.env.SOLEN_COST_STORE_DIR;

beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "solen-cost-"));
  process.env.SOLEN_COST_STORE_DIR = directory;
});

afterEach(async () => {
  if (previous === undefined) delete process.env.SOLEN_COST_STORE_DIR;
  else process.env.SOLEN_COST_STORE_DIR = previous;
  await rm(directory, { recursive: true, force: true });
});

describe("recordUsageEvent", () => {
  it("ignores calls with no usage or zero total tokens", async () => {
    await recordUsageEvent({ provider: "ollama", model: "llama3.2:latest" });
    await recordUsageEvent({
      provider: "ollama",
      model: "llama3.2:latest",
      usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 },
    });
    const snapshot = await getCostSnapshot("all");
    expect(snapshot.requests).toBe(0);
  });

  it("records real usage and defaults total_tokens from prompt+completion", async () => {
    await recordUsageEvent({
      provider: "openai",
      model: "gpt-5.6-terra",
      usage: { prompt_tokens: 100, completion_tokens: 50 },
      timestampMs: 1_000,
    });
    const snapshot = await getCostSnapshot("all");
    expect(snapshot.requests).toBe(1);
    expect(snapshot.totalTokens).toBe(150);
    expect(snapshot.breakdown[0]).toMatchObject({
      provider: "openai",
      model: "gpt-5.6-terra",
      promptTokens: 100,
      completionTokens: 50,
      totalTokens: 150,
      costUsd: null,
    });
  });
});

describe("model pricing and cost snapshot", () => {
  it("leaves cost unpriced until pricing is explicitly configured", async () => {
    await recordUsageEvent({
      provider: "openai",
      model: "gpt-5.6-terra",
      usage: { prompt_tokens: 1_000_000, completion_tokens: 1_000_000 },
      timestampMs: 1_000,
    });
    const before = await getCostSnapshot("all");
    expect(before.totalCostUsd).toBe(0);
    expect(before.hasUnpricedUsage).toBe(true);
    expect(before.breakdown[0].costUsd).toBeNull();

    await setModelPricing("gpt-5.6-terra", { inputPer1M: 2, outputPer1M: 10 });
    const after = await getCostSnapshot("all");
    expect(after.hasUnpricedUsage).toBe(false);
    expect(after.totalCostUsd).toBe(12);
    expect(after.breakdown[0].costUsd).toBe(12);
  });

  it("keeps pricing for other models when updating one", async () => {
    await setModelPricing("model-a", { inputPer1M: 1, outputPer1M: 2 });
    await setModelPricing("model-b", { inputPer1M: 3, outputPer1M: 4 });
    const pricing = await getModelPricing();
    expect(pricing).toEqual({
      "model-a": { inputPer1M: 1, outputPer1M: 2 },
      "model-b": { inputPer1M: 3, outputPer1M: 4 },
    });
  });

  it("filters usage by period", async () => {
    const now = Date.now();
    await recordUsageEvent({
      provider: "ollama",
      model: "llama3.2:latest",
      usage: { prompt_tokens: 10, completion_tokens: 10 },
      timestampMs: now - 40 * 86400000,
    });
    await recordUsageEvent({
      provider: "ollama",
      model: "llama3.2:latest",
      usage: { prompt_tokens: 10, completion_tokens: 10 },
      timestampMs: now,
    });

    expect((await getCostSnapshot("month")).requests).toBe(1);
    expect((await getCostSnapshot("all")).requests).toBe(2);
  });

  it("scopes today to the local calendar day, not a rolling 24 hours", async () => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    await recordUsageEvent({
      provider: "ollama",
      model: "llama3.2:latest",
      usage: { prompt_tokens: 5, completion_tokens: 5 },
      timestampMs: startOfToday - 1,
    });
    await recordUsageEvent({
      provider: "ollama",
      model: "llama3.2:latest",
      usage: { prompt_tokens: 5, completion_tokens: 5 },
      timestampMs: startOfToday + 1,
    });

    expect((await getCostSnapshot("today")).requests).toBe(1);
  });
});
