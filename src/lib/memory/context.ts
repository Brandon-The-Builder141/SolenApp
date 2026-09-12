import type { SupabaseClient } from "@supabase/supabase-js";
import type { AssistantMessage } from "@/lib/validation/assistant";

type Client = SupabaseClient;

function keywordsFromMessages(messages: AssistantMessage[]): string[] {
  const latest = [...messages].reverse().find((message) => message.role === "user")?.content ?? "";
  return [
    ...new Set(
      latest
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((word) => word.length >= 4)
        .slice(0, 12)
    ),
  ];
}

function memoryMatchesKeywords(statement: string, keywords: string[]): boolean {
  const normalized = statement.toLowerCase();
  return keywords.length === 0 || keywords.some((keyword) => normalized.includes(keyword));
}

const RELEVANCE_WEIGHTS = { keyword: 0.55, recency: 0.25, confidence: 0.2 };
const RECENCY_HALF_LIFE_MS = 14 * 86400000;

function keywordOverlapScore(statement: string, keywords: string[]): number {
  if (keywords.length === 0) return 0.5;
  const normalized = statement.toLowerCase();
  const hits = keywords.filter((keyword) => normalized.includes(keyword)).length;
  return hits / keywords.length;
}

function recencyScore(timestamp: string | null | undefined, nowMs: number): number {
  if (!timestamp) return 0;
  const ageMs = nowMs - new Date(timestamp).getTime();
  return Number.isFinite(ageMs) && ageMs >= 0 ? Math.exp(-ageMs / RECENCY_HALF_LIFE_MS) : 0;
}

/** Weighted blend of keyword overlap, recency and confidence, each normalized to [0, 1]. */
export function memoryRelevanceScore({
  statement,
  keywords,
  confidence,
  timestamp,
  nowMs = Date.now(),
}: {
  statement: string;
  keywords: string[];
  confidence: number;
  timestamp: string | null | undefined;
  nowMs?: number;
}): number {
  return (
    RELEVANCE_WEIGHTS.keyword * keywordOverlapScore(statement, keywords) +
    RELEVANCE_WEIGHTS.recency * recencyScore(timestamp, nowMs) +
    RELEVANCE_WEIGHTS.confidence * Math.max(0, Math.min(1, confidence / 100))
  );
}

export async function loadAssistantMemoryContext({
  client,
  userId,
  messages,
}: {
  client: Client;
  userId: string;
  messages: AssistantMessage[];
}): Promise<string[]> {
  const keywords = keywordsFromMessages(messages);

  const { data: context, error: contextError } = await client
    .from("working_contexts")
    .select("immediate_facts")
    .eq("user_id", userId)
    .maybeSingle();

  if (contextError) throw contextError;

  const immediateFacts = Array.isArray(context?.immediate_facts)
    ? (context.immediate_facts as Array<{ statement?: unknown }>)
        .map((fact) => (typeof fact.statement === "string" ? fact.statement : null))
        .filter((statement): statement is string => Boolean(statement))
        .slice(-6)
    : [];

  const { data: memories, error: memoriesError } = await client
    .from("semantic_memories")
    .select("statement, category, confidence, last_confirmed_at, created_at")
    .eq("user_id", userId)
    .in("status", ["active", "uncertain"])
    .order("last_confirmed_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(24);

  if (memoriesError) throw memoriesError;

  const nowMs = Date.now();
  const semantic = (
    (memories ?? []) as Array<{
      statement?: unknown;
      confidence?: unknown;
      last_confirmed_at?: unknown;
      created_at?: unknown;
    }>
  )
    .map((memory) => ({
      statement: typeof memory.statement === "string" ? memory.statement : "",
      confidence: typeof memory.confidence === "number" ? memory.confidence : 0,
      timestamp:
        (typeof memory.last_confirmed_at === "string" ? memory.last_confirmed_at : null) ??
        (typeof memory.created_at === "string" ? memory.created_at : null),
    }))
    .filter(
      (memory) =>
        memory.statement.length > 0 &&
        memory.confidence >= 60 &&
        memoryMatchesKeywords(memory.statement, keywords)
    )
    .map((memory) => ({
      ...memory,
      relevance: memoryRelevanceScore({ ...memory, keywords, nowMs }),
    }))
    .sort((a, b) => b.relevance - a.relevance)
    .slice(0, 8)
    .map((memory) => memory.statement);

  return [...immediateFacts.map((fact) => `Short-term: ${fact}`), ...semantic];
}
