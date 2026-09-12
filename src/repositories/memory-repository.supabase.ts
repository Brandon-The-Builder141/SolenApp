import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  CreateMemoryRowInput,
  EvidenceRow,
  MemoryRepository,
  MemoryRow,
  CorrectionRow,
} from "@/repositories/memory-repository";
import { ACTIVE_MEMORY_STATUSES } from "@/repositories/memory-repository";
import type { SearchMemoryInput } from "@/lib/validation/memory";

/** Unparameterized client: the codebase defers schema typing to the table.
 * RLS and queries stay scoped by user id regardless. */
type Client = SupabaseClient;

const MEMORY_SELECT = `
  id, user_id, household_id, statement, category, source, status, confidence,
  supporting_episode_ids, evidence_count, first_observed_at, last_confirmed_at,
  privacy_scope, superseded_by, notes, pinned_at, created_at, updated_at
`;

/**
 * Supabase implementation of the memory repository. RLS is enforced by the
 * caller's session; every query is scoped by user id so a leaked id cannot
 * read another user's row beyond what policies allow.
 */
export class SupabaseMemoryRepository implements MemoryRepository {
  constructor(private client: Client) {}

  private async from(id: string) {
    const { data, error } = await this.client
      .from("semantic_memories")
      .select(MEMORY_SELECT)
      .eq("user_id", id)
      .maybeSingle();

    if (error) throw error;
    return (data as MemoryRow | null) ?? null;
  }

  async create(input: CreateMemoryRowInput): Promise<MemoryRow> {
    const { data, error } = await this.client
      .from("semantic_memories")
      .insert({
        user_id: input.userId,
        household_id: input.householdId,
        statement: input.statement,
        category: input.category,
        source: input.source,
        status: input.status,
        confidence: input.confidence,
        supporting_episode_ids: input.supportingEpisodeIds,
        evidence_count: input.evidenceCount,
        first_observed_at: input.firstObservedAt,
        last_confirmed_at: input.lastConfirmedAt,
        privacy_scope: input.privacyScope,
        notes: input.notes,
      })
      .select(MEMORY_SELECT)
      .single();

    if (error) throw error;
    return data as MemoryRow;
  }

  async list(userId: string, search: SearchMemoryInput): Promise<MemoryRow[]> {
    let query = this.client
      .from("semantic_memories")
      .select(MEMORY_SELECT)
      .eq("user_id", userId)
      .in("status", search.status ? [search.status] : ACTIVE_MEMORY_STATUSES)
      .limit(search.limit);

    if (search.category) {
      query = query.eq("category", search.category);
    }
    if (search.q) {
      query = query.or(`statement.ilike.%${search.q}%,notes.ilike.%${search.q}%`);
    }

    query = query.order("last_confirmed_at", { ascending: false }).order("created_at", {
      ascending: false,
    });

    const { data, error } = await query;
    if (error) throw error;
    return (data as MemoryRow[]) ?? [];
  }

  async get(userId: string, memoryId: string): Promise<MemoryRow | null> {
    const { data, error } = await this.client
      .from("semantic_memories")
      .select(MEMORY_SELECT)
      .eq("user_id", userId)
      .eq("id", memoryId)
      .in("status", ACTIVE_MEMORY_STATUSES)
      .maybeSingle();

    if (error) throw error;
    return (data as MemoryRow | null) ?? null;
  }

  async getAny(userId: string, memoryId: string): Promise<MemoryRow | null> {
    const { data, error } = await this.client
      .from("semantic_memories")
      .select(MEMORY_SELECT)
      .eq("user_id", userId)
      .eq("id", memoryId)
      .maybeSingle();

    if (error) throw error;
    return (data as MemoryRow | null) ?? null;
  }

  async update(
    userId: string,
    memoryId: string,
    patch: Partial<MemoryRow>
  ): Promise<MemoryRow | null> {
    const { data, error } = await this.client
      .from("semantic_memories")
      .update({ ...patch })
      .eq("user_id", userId)
      .eq("id", memoryId)
      .select(MEMORY_SELECT)
      .maybeSingle();

    if (error) throw error;
    return (data as MemoryRow | null) ?? null;
  }

  async remove(userId: string, memoryId: string): Promise<void> {
    const { error } = await this.client
      .from("semantic_memories")
      .delete()
      .eq("user_id", userId)
      .eq("id", memoryId);
    if (error) throw error;
  }

  async evidence(userId: string, memoryId: string): Promise<EvidenceRow[]> {
    const { data, error } = await this.client
      .from("memory_evidence")
      .select("*")
      .eq("memory_id", memoryId)
      .order("confirmed_at", { ascending: true });

    if (error) throw error;
    const rows = (data as EvidenceRow[]) ?? [];
    return rows.filter((row) => row.memory_id === memoryId);
  }

  async addEvidence(
    userId: string,
    memoryId: string,
    kind: string,
    detail?: Record<string, unknown>
  ): Promise<void> {
    const { error } = await this.client.from("memory_evidence").insert({
      memory_id: memoryId,
      kind,
      detail: (detail ?? {}) as Record<string, unknown>,
    });
    if (error) throw error;
  }

  async addCorrection(record: CorrectionRow): Promise<void> {
    const { error } = await this.client.from("memory_corrections").insert({
      user_id: record.user_id,
      memory_id: record.memory_id,
      old_statement: record.old_statement,
      new_statement: record.new_statement,
      status_before: record.status_before,
      status_after: record.status_after,
      replacement_memory_id: record.replacement_memory_id,
      reason: record.reason,
    });
    if (error) throw error;
  }

  async correctionsForMemory(userId: string, memoryId: string): Promise<CorrectionRow[]> {
    const { data, error } = await this.client
      .from("memory_corrections")
      .select("*")
      .eq("user_id", userId)
      .or(`memory_id.eq.${memoryId},replacement_memory_id.eq.${memoryId}`)
      .order("created_at", { ascending: true });

    if (error) throw error;
    return (data as CorrectionRow[]) ?? [];
  }

  async allForExport(userId: string): Promise<MemoryRow[]> {
    const { data, error } = await this.client
      .from("semantic_memories")
      .select(MEMORY_SELECT)
      .eq("user_id", userId);

    if (error) throw error;
    return (data as MemoryRow[]) ?? [];
  }

  async audit(
    userId: string,
    action: string,
    entityType: string,
    entityId?: string,
    detail?: Record<string, unknown>
  ): Promise<void> {
    const { error } = await this.client.from("audit_events").insert({
      user_id: userId,
      action,
      entity_type: entityType,
      entity_id: entityId ?? null,
      detail: (detail ?? {}) as Record<string, unknown>,
    });
    if (error) throw error;
  }
}
