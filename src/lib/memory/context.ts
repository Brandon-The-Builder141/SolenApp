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

  const semantic = ((memories ?? []) as Array<{ statement?: unknown; confidence?: unknown }>)
    .map((memory) => ({
      statement: typeof memory.statement === "string" ? memory.statement : "",
      confidence: typeof memory.confidence === "number" ? memory.confidence : 0,
    }))
    .filter(
      (memory) =>
        memory.statement.length > 0 &&
        memory.confidence >= 60 &&
        memoryMatchesKeywords(memory.statement, keywords)
    )
    .slice(0, 8)
    .map((memory) => memory.statement);

  return [...immediateFacts.map((fact) => `Short-term: ${fact}`), ...semantic];
}
