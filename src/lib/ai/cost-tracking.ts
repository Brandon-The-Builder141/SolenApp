import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { withLocalFileLock, writeAtomicJson } from "@/lib/storage/local-file";
import type { AssistantProvider } from "@/lib/ai/assistant";

function storeDirectory() {
  return process.env.SOLEN_COST_STORE_DIR || path.join(process.cwd(), ".solen");
}
function usagePath() {
  return path.join(storeDirectory(), "cost-usage.json");
}
function pricingPath() {
  return path.join(storeDirectory(), "cost-pricing.json");
}

const usageEventSchema = z.object({
  provider: z.enum(["openai", "openrouter", "ollama", "local"]),
  model: z.string().trim().min(1),
  promptTokens: z.number().finite().nonnegative(),
  completionTokens: z.number().finite().nonnegative(),
  totalTokens: z.number().finite().nonnegative(),
  timestampMs: z.number().finite(),
});
const usageStoreSchema = z.object({ events: z.array(usageEventSchema) });
export type UsageEvent = z.infer<typeof usageEventSchema>;

/** Dollars per 1 million tokens. Unset until the user configures it: no fabricated pricing. */
const modelPricingSchema = z.object({
  inputPer1M: z.number().finite().nonnegative(),
  outputPer1M: z.number().finite().nonnegative(),
});
const pricingStoreSchema = z.object({ models: z.record(z.string(), modelPricingSchema) });
export type ModelPricing = z.infer<typeof modelPricingSchema>;

const MAX_EVENTS = 20_000;
const MAX_EVENT_AGE_MS = 180 * 86400000;

async function readJson<T>(filePath: string, schema: z.ZodType<T>, fallback: T): Promise<T> {
  try {
    return schema.parse(JSON.parse(await readFile(/*turbopackIgnore: true*/ filePath, "utf8")));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return fallback;
    throw error;
  }
}

export async function recordUsageEvent(input: {
  provider: AssistantProvider;
  model: string;
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  timestampMs?: number;
}): Promise<void> {
  if (!input.usage) return;
  const promptTokens = input.usage.prompt_tokens ?? 0;
  const completionTokens = input.usage.completion_tokens ?? 0;
  const totalTokens = input.usage.total_tokens ?? promptTokens + completionTokens;
  if (totalTokens <= 0) return;

  await withLocalFileLock(usagePath(), async () => {
    const store = await readJson(usagePath(), usageStoreSchema, { events: [] });
    const now = input.timestampMs ?? Date.now();
    const event: UsageEvent = {
      provider: input.provider,
      model: input.model,
      promptTokens,
      completionTokens,
      totalTokens,
      timestampMs: now,
    };
    const events = [...store.events, event].filter((item) => now - item.timestampMs <= MAX_EVENT_AGE_MS).slice(-MAX_EVENTS);
    await writeAtomicJson(usagePath(), usageStoreSchema.parse({ events }));
  });
}

export async function getModelPricing(): Promise<Record<string, ModelPricing>> {
  return (await readJson(pricingPath(), pricingStoreSchema, { models: {} })).models;
}

export async function setModelPricing(model: string, pricing: ModelPricing): Promise<void> {
  if (!model.trim()) throw new Error("Model name is required.");
  await withLocalFileLock(pricingPath(), async () => {
    const store = await readJson(pricingPath(), pricingStoreSchema, { models: {} });
    await writeAtomicJson(
      pricingPath(),
      pricingStoreSchema.parse({ models: { ...store.models, [model]: pricing } })
    );
  });
}

function eventCost(event: UsageEvent, pricing: Record<string, ModelPricing>): number | null {
  const rate = pricing[event.model];
  if (!rate) return null;
  return (event.promptTokens / 1_000_000) * rate.inputPer1M + (event.completionTokens / 1_000_000) * rate.outputPer1M;
}

export type CostPeriod = "today" | "week" | "month" | "all";

function periodStartMs(period: CostPeriod, nowMs: number): number {
  if (period === "all") return 0;
  const now = new Date(nowMs);
  if (period === "today") return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (period === "week") return nowMs - 7 * 86400000;
  return nowMs - 30 * 86400000;
}

export interface CostBreakdownEntry {
  provider: string;
  model: string;
  requests: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd: number | null;
}

export interface CostSnapshot {
  period: CostPeriod;
  totalCostUsd: number;
  hasUnpricedUsage: boolean;
  totalTokens: number;
  requests: number;
  breakdown: CostBreakdownEntry[];
}

export async function getCostSnapshot(period: CostPeriod, nowMs = Date.now()): Promise<CostSnapshot> {
  const [store, pricing] = await Promise.all([
    readJson(usagePath(), usageStoreSchema, { events: [] }),
    getModelPricing(),
  ]);
  const since = periodStartMs(period, nowMs);
  const events = store.events.filter((event) => event.timestampMs >= since);

  const byKey = new Map<string, CostBreakdownEntry>();
  let hasUnpricedUsage = false;
  for (const event of events) {
    const key = `${event.provider}:${event.model}`;
    const cost = eventCost(event, pricing);
    if (cost === null) hasUnpricedUsage = true;
    const entry = byKey.get(key) ?? {
      provider: event.provider,
      model: event.model,
      requests: 0,
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      costUsd: null,
    };
    entry.requests += 1;
    entry.promptTokens += event.promptTokens;
    entry.completionTokens += event.completionTokens;
    entry.totalTokens += event.totalTokens;
    entry.costUsd = cost === null ? entry.costUsd : (entry.costUsd ?? 0) + cost;
    byKey.set(key, entry);
  }

  const breakdown = [...byKey.values()].sort((a, b) => b.totalTokens - a.totalTokens);
  return {
    period,
    totalCostUsd: breakdown.reduce((sum, entry) => sum + (entry.costUsd ?? 0), 0),
    hasUnpricedUsage,
    totalTokens: events.reduce((sum, event) => sum + event.totalTokens, 0),
    requests: events.length,
    breakdown,
  };
}
