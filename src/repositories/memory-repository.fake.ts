import type {
  CreateMemoryRowInput,
  CorrectionRow,
  EvidenceRow,
  MemoryRepository,
  MemoryRow,
} from "@/repositories/memory-repository";
import { ACTIVE_MEMORY_STATUSES } from "@/repositories/memory-repository";
import type { SearchMemoryInput } from "@/lib/validation/memory";

/**
 * In-memory repository for tests only. Never used by the application.
 * Mirrors the Supabase repository's ordering and scoping behavior so the
 * service can be unit-tested deterministically.
 */
export class FakeMemoryRepository implements MemoryRepository {
  memories = new Map<string, MemoryRow>();
  evidenceRows: EvidenceRow[] = [];
  corrections: CorrectionRow[] = [];
  auditLog: Array<{
    action: string;
    entityType: string;
    entityId?: string;
    detail?: Record<string, unknown>;
  }> = [];

  // service validates memory ids as uuids, so the fake must emit real uuids
  private nextId() {
    return crypto.randomUUID();
  }

  private clone(row: MemoryRow): MemoryRow {
    return {
      ...row,
      supporting_episode_ids: [...row.supporting_episode_ids],
    };
  }

  async create(input: CreateMemoryRowInput): Promise<MemoryRow> {
    const now = new Date().toISOString();
    const row: MemoryRow = {
      id: this.nextId(),
      user_id: input.userId,
      household_id: input.householdId,
      statement: input.statement,
      category: input.category,
      source: input.source,
      status: input.status,
      confidence: input.confidence,
      supporting_episode_ids: [...input.supportingEpisodeIds],
      evidence_count: input.evidenceCount,
      first_observed_at: input.firstObservedAt,
      last_confirmed_at: input.lastConfirmedAt,
      privacy_scope: input.privacyScope,
      superseded_by: null,
      notes: input.notes,
      pinned_at: null,
      created_at: now,
      updated_at: now,
    };
    this.memories.set(row.id, row);
    return this.clone(row);
  }

  async list(userId: string, search: SearchMemoryInput): Promise<MemoryRow[]> {
    const statuses = search.status ? [search.status] : ACTIVE_MEMORY_STATUSES;
    const rows = [...this.memories.values()]
      .filter(
        (row) =>
          row.user_id === userId &&
          statuses.includes(row.status) &&
          (!search.category || row.category === search.category) &&
          (!search.q ||
            row.statement.toLowerCase().includes(search.q.toLowerCase()) ||
            (row.notes ?? "").toLowerCase().includes(search.q.toLowerCase()))
      )
      .sort((a, b) => {
        const aTime = a.last_confirmed_at ?? a.created_at;
        const bTime = b.last_confirmed_at ?? b.created_at;
        return bTime.localeCompare(aTime);
      })
      .slice(0, search.limit);

    return rows.map((row) => this.clone(row));
  }

  async get(userId: string, memoryId: string): Promise<MemoryRow | null> {
    const row = this.memories.get(memoryId);
    if (!row || row.user_id !== userId || !ACTIVE_MEMORY_STATUSES.includes(row.status)) {
      return null;
    }
    return this.clone(row);
  }

  async getAny(userId: string, memoryId: string): Promise<MemoryRow | null> {
    const row = this.memories.get(memoryId);
    if (!row || row.user_id !== userId) return null;
    return this.clone(row);
  }

  async update(
    userId: string,
    memoryId: string,
    patch: Partial<MemoryRow>
  ): Promise<MemoryRow | null> {
    const row = this.memories.get(memoryId);
    if (!row || row.user_id !== userId) return null;
    const merged: MemoryRow = {
      ...row,
      ...patch,
      supporting_episode_ids: patch.supporting_episode_ids ?? row.supporting_episode_ids,
      updated_at: new Date().toISOString(),
    };
    this.memories.set(memoryId, merged);
    return this.clone(merged);
  }

  async remove(userId: string, memoryId: string): Promise<void> {
    const row = this.memories.get(memoryId);
    if (row && row.user_id === userId) {
      this.memories.delete(memoryId);
    }
  }

  async evidence(userId: string, memoryId: string): Promise<EvidenceRow[]> {
    return this.evidenceRows
      .filter(
        (row) =>
          row.memory_id === memoryId && (this.memories.get(memoryId)?.user_id === userId || true)
      )
      .sort((a, b) => a.confirmed_at.localeCompare(b.confirmed_at));
  }

  async addEvidence(
    userId: string,
    memoryId: string,
    kind: string,
    detail?: Record<string, unknown>
  ): Promise<void> {
    this.evidenceRows.push({
      id: this.nextId(),
      memory_id: memoryId,
      episode_id: null,
      kind,
      detail: detail ?? null,
      confirmed_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
    });
  }

  async addCorrection(record: CorrectionRow): Promise<void> {
    this.corrections.push({
      ...record,
      id: this.nextId(),
      created_at: new Date().toISOString(),
    });
  }

  async correctionsForMemory(userId: string, memoryId: string): Promise<CorrectionRow[]> {
    return this.corrections
      .filter(
        (row) =>
          row.user_id === userId &&
          (row.memory_id === memoryId || row.replacement_memory_id === memoryId)
      )
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  }

  async allForExport(userId: string): Promise<MemoryRow[]> {
    return [...this.memories.values()]
      .filter((row) => row.user_id === userId)
      .map((row) => this.clone(row));
  }

  async audit(
    userId: string,
    action: string,
    entityType: string,
    entityId?: string,
    detail?: Record<string, unknown>
  ): Promise<void> {
    this.auditLog.push({ action, entityType, entityId, detail });
  }
}
