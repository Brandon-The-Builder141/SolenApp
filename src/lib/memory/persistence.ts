import type { SupabaseClient } from "@supabase/supabase-js";
import type { ApprovedMemoryCandidate } from "@/lib/validation/memory";
import type { EpisodeKind, EvidenceKind, MemorySource } from "@/types/domain";
import { prepareSemanticMemoryWrite } from "@/lib/memory/dedup";

type Client = SupabaseClient;

export type MemoryPersistenceKind = "working_context" | "episode" | "semantic_memory";

export interface MemoryPersistenceResult {
  kind: MemoryPersistenceKind;
  id: string;
}

interface WorkingFact {
  id: string;
  statement: string;
  category: string;
  confidence: number;
  reason: string;
  source: string;
  createdAt: string;
}

export function memoryPersistenceKind(candidate: ApprovedMemoryCandidate): MemoryPersistenceKind {
  if (candidate.tier === "short_term") return "working_context";
  if (candidate.tier === "episodic") return "episode";
  return "semantic_memory";
}

export function memorySourceForCandidate(candidate: ApprovedMemoryCandidate): MemorySource {
  if (candidate.source === "explicit_remember") return "user";
  if (candidate.source === "episode") return "assistant_observation";
  return "assistant_infer";
}

export function evidenceKindForCandidate(candidate: ApprovedMemoryCandidate): EvidenceKind {
  return candidate.source === "explicit_remember" ? "user_statement" : "explicit_confirmation";
}

function episodeKindForCandidate(candidate: ApprovedMemoryCandidate): EpisodeKind {
  if (candidate.category === "food") return "cooking";
  if (candidate.category === "work") return "coding";
  if (candidate.category === "routine") return "routine";
  return "event";
}

function validDateOrNow(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? new Date().toISOString() : date.toISOString();
}

async function commitShortTermFact({
  client,
  userId,
  candidate,
  conversationId,
}: {
  client: Client;
  userId: string;
  candidate: ApprovedMemoryCandidate;
  conversationId?: string | null;
}): Promise<MemoryPersistenceResult> {
  const { data, error } = await client
    .from("working_contexts")
    .select("id, immediate_facts, active_conversation_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;

  const existingFacts = Array.isArray(data?.immediate_facts)
    ? (data.immediate_facts as WorkingFact[])
    : [];
  const fact: WorkingFact = {
    id: candidate.id,
    statement: candidate.statement,
    category: candidate.category,
    confidence: candidate.confidence,
    reason: candidate.reason,
    source: candidate.source,
    createdAt: candidate.createdAt,
  };
  const immediateFacts = [...existingFacts.filter((item) => item.id !== candidate.id), fact].slice(
    -20
  );

  const { data: upserted, error: upsertError } = await client
    .from("working_contexts")
    .upsert(
      {
        user_id: userId,
        active_conversation_id: conversationId ?? data?.active_conversation_id ?? null,
        immediate_facts: immediateFacts,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    )
    .select("id")
    .single();

  if (upsertError) throw upsertError;
  if (typeof upserted?.id !== "string") throw new Error("Working context was not saved.");
  return { kind: "working_context", id: upserted.id };
}

async function commitEpisode({
  client,
  userId,
  candidate,
  conversationId,
}: {
  client: Client;
  userId: string;
  candidate: ApprovedMemoryCandidate;
  conversationId?: string | null;
}): Promise<MemoryPersistenceResult> {
  const { data, error } = await client
    .from("episodes")
    .insert({
      user_id: userId,
      kind: episodeKindForCandidate(candidate),
      title: candidate.statement.slice(0, 90),
      summary: candidate.statement,
      detail: {
        candidate_id: candidate.id,
        candidate_source: candidate.source,
        conversation_id: conversationId ?? null,
        reason: candidate.reason,
      },
      occurred_at: validDateOrNow(candidate.createdAt),
    })
    .select("id")
    .single();

  if (error) throw error;
  if (typeof data?.id !== "string") throw new Error("Episode was not saved.");

  const { error: auditError } = await client.from("audit_events").insert({
    user_id: userId,
    action: "episode.create",
    entity_type: "episode",
    entity_id: data.id,
    detail: {
      candidate_id: candidate.id,
      conversation_id: conversationId ?? null,
    },
  });

  if (auditError) throw auditError;
  return { kind: "episode", id: data.id };
}

async function findMergeableSemanticMemory({
  client,
  userId,
  candidate,
}: {
  client: Client;
  userId: string;
  candidate: ApprovedMemoryCandidate;
}) {
  const { data, error } = await client
    .from("semantic_memories")
    .select("id, statement, category, confidence, evidence_count")
    .eq("user_id", userId)
    .in("status", ["active", "uncertain"]);

  if (error) throw error;

  const existing = ((data ?? []) as Array<{
    id: string;
    statement: string;
    category: string;
    confidence: number;
    evidence_count: number;
  }>).filter((row) => typeof row.id === "string" && typeof row.statement === "string");

  const decision = prepareSemanticMemoryWrite(existing, candidate.statement, candidate.category);
  if (decision.action === "save") return null;
  const match = existing.find((row) => row.id === decision.matchId);
  if (!match) return null;
  return { decision, match };
}

async function mergeIntoSemanticMemory({
  client,
  userId,
  candidate,
  conversationId,
  decision,
  match,
}: {
  client: Client;
  userId: string;
  candidate: ApprovedMemoryCandidate;
  conversationId?: string | null;
  decision: ReturnType<typeof prepareSemanticMemoryWrite>;
  match: { id: string; statement: string; confidence: number; evidence_count: number };
}): Promise<MemoryPersistenceResult> {
  const now = new Date().toISOString();
  const { error: updateError } = await client
    .from("semantic_memories")
    .update({
      statement: decision.mergedStatement ?? match.statement,
      confidence: Math.max(match.confidence, candidate.confidence),
      evidence_count: match.evidence_count + 1,
      last_confirmed_at: now,
    })
    .eq("id", match.id)
    .eq("user_id", userId);

  if (updateError) throw updateError;

  const { error: evidenceError } = await client.from("memory_evidence").insert({
    memory_id: match.id,
    kind: evidenceKindForCandidate(candidate),
    detail: {
      candidate_id: candidate.id,
      candidate_source: candidate.source,
      conversation_id: conversationId ?? null,
      reason: candidate.reason,
    },
  });

  if (evidenceError) throw evidenceError;

  const { error: auditError } = await client.from("audit_events").insert({
    user_id: userId,
    action: "memory.merge",
    entity_type: "semantic_memory",
    entity_id: match.id,
    detail: {
      candidate_id: candidate.id,
      action: decision.action,
      similarity: decision.similarity,
    },
  });

  if (auditError) throw auditError;
  return { kind: "semantic_memory", id: match.id };
}

async function commitSemanticMemory({
  client,
  userId,
  candidate,
  conversationId,
}: {
  client: Client;
  userId: string;
  candidate: ApprovedMemoryCandidate;
  conversationId?: string | null;
}): Promise<MemoryPersistenceResult> {
  const mergeable = await findMergeableSemanticMemory({ client, userId, candidate });
  if (mergeable) {
    return mergeIntoSemanticMemory({
      client,
      userId,
      candidate,
      conversationId,
      decision: mergeable.decision,
      match: mergeable.match,
    });
  }

  const now = new Date().toISOString();
  const { data, error } = await client
    .from("semantic_memories")
    .insert({
      user_id: userId,
      household_id: null,
      statement: candidate.statement,
      category: candidate.category,
      source: memorySourceForCandidate(candidate),
      status: "active",
      confidence: candidate.confidence,
      supporting_episode_ids: [],
      evidence_count: 1,
      first_observed_at: validDateOrNow(candidate.createdAt),
      last_confirmed_at: now,
      privacy_scope: "private",
      notes: candidate.reason,
    })
    .select("id")
    .single();

  if (error) throw error;
  if (typeof data?.id !== "string") throw new Error("Memory was not saved.");

  const evidenceKind = evidenceKindForCandidate(candidate);
  const { error: evidenceError } = await client.from("memory_evidence").insert({
    memory_id: data.id,
    kind: evidenceKind,
    detail: {
      candidate_id: candidate.id,
      candidate_source: candidate.source,
      conversation_id: conversationId ?? null,
      reason: candidate.reason,
    },
  });

  if (evidenceError) throw evidenceError;

  const { error: auditError } = await client.from("audit_events").insert({
    user_id: userId,
    action: "memory.create",
    entity_type: "semantic_memory",
    entity_id: data.id,
    detail: {
      candidate_id: candidate.id,
      source: candidate.source,
      tier: candidate.tier,
    },
  });

  if (auditError) throw auditError;
  return { kind: "semantic_memory", id: data.id };
}

export async function commitApprovedMemoryCandidate({
  client,
  userId,
  candidate,
  conversationId,
}: {
  client: Client;
  userId: string;
  candidate: ApprovedMemoryCandidate;
  conversationId?: string | null;
}): Promise<MemoryPersistenceResult> {
  const kind = memoryPersistenceKind(candidate);
  if (kind === "working_context") {
    return commitShortTermFact({ client, userId, candidate, conversationId });
  }
  if (kind === "episode") {
    return commitEpisode({ client, userId, candidate, conversationId });
  }
  return commitSemanticMemory({ client, userId, candidate, conversationId });
}
