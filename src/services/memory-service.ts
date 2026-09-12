import type { MemoryRepository } from "@/repositories/memory-repository";
import {
  correctMemorySchema,
  createMemorySchema,
  memoryIdSchema,
  rejectMemorySchema,
  searchMemorySchema,
  type CreateMemoryInput,
  type CorrectMemoryInput,
  type MemoryIdInput,
  type RejectMemoryInput,
  type SearchMemoryInput,
} from "@/lib/validation/memory";
import type { SemanticMemory } from "@/types/domain";
import {
  toCorrection,
  toEvidence,
  toMemory,
  type CorrectionView,
  type EvidenceView,
} from "@/services/memory-mappers";

export type MemoryErrorCode = "validation" | "not-found" | "not-editable" | "db-unavailable";

export class MemoryError extends Error {
  constructor(
    message: string,
    public readonly code: MemoryErrorCode
  ) {
    super(message);
    this.name = "MemoryError";
  }
}

export interface MemoryProvenance {
  memory: SemanticMemory;
  evidence: EvidenceView[];
  corrections: CorrectionView[];
}

export interface MemoryExportBundle {
  memories: SemanticMemory[];
  exportedAt: string;
}

/** Non-obvious user gating: shared memories require a household. */
const HOUSEHOLD_SHARED_NOT_AVAILABLE =
  "Shared memories need a household, which arrives in a later phase. Keep it private for now.";

/**
 * Memory domain service. All policy lives here: what can be created, how
 * corrections deprecate rather than overwrite, how provenance is exposed,
 * and what gets audited. The repository is purely mechanical.
 */
export class MemoryService {
  constructor(private readonly repo: MemoryRepository) {}

  async create(userId: string, raw: CreateMemoryInput): Promise<SemanticMemory> {
    const parsed = createMemorySchema.safeParse(raw);
    if (!parsed.success) {
      throw new MemoryError("Invalid memory input.", "validation");
    }
    if (parsed.data.privacyScope === "household_shared") {
      throw new MemoryError(HOUSEHOLD_SHARED_NOT_AVAILABLE, "not-editable");
    }

    const now = new Date().toISOString();
    const created = await this.repo.create({
      userId,
      statement: parsed.data.statement,
      category: parsed.data.category,
      source: "user",
      status: "active",
      confidence: 95,
      evidenceCount: 1,
      supportingEpisodeIds: [],
      firstObservedAt: now,
      lastConfirmedAt: now,
      privacyScope: parsed.data.privacyScope,
      householdId: null,
      notes: parsed.data.notes ?? null,
    });

    await this.repo.addEvidence(userId, created.id, "user_statement", { by: "user" });
    await this.repo.audit(userId, "memory.create", "semantic_memory", created.id, {
      statement: created.statement,
    });

    return toMemory(created);
  }

  async list(userId: string, raw: SearchMemoryInput): Promise<SemanticMemory[]> {
    const parsed = searchMemorySchema.safeParse(raw);
    if (!parsed.success) {
      throw new MemoryError("Invalid search criteria.", "validation");
    }
    const rows = await this.repo.list(userId, parsed.data);
    return rows.map(toMemory);
  }

  private async editableMemory(userId: string, memoryId: string) {
    const row = await this.repo.get(userId, memoryId);
    if (!row) {
      throw new MemoryError("That memory is not here anymore.", "not-found");
    }
    return row;
  }

  /**
   * Corrections never overwrite. The old memory is deprecated
   * (status → superseded, linked to its replacement) and a new confirmed
   * fact is created with source "correction". Retrieval sees only the
   * newer confirmed fact.
   */
  async correct(
    userId: string,
    raw: CorrectMemoryInput
  ): Promise<{ memory: SemanticMemory; supersededId: string }> {
    const parsed = correctMemorySchema.safeParse(raw);
    if (!parsed.success) {
      throw new MemoryError("Invalid correction.", "validation");
    }

    const oldRow = await this.editableMemory(userId, parsed.data.memoryId);
    if (oldRow.statement === parsed.data.newStatement) {
      throw new MemoryError("Nothing changed — the memory already says that.", "not-editable");
    }

    const now = new Date().toISOString();
    const replacement = await this.repo.create({
      userId,
      statement: parsed.data.newStatement,
      category: oldRow.category,
      source: "correction",
      status: "active",
      confidence: Math.max(95, oldRow.confidence),
      evidenceCount: oldRow.evidence_count + 1,
      supportingEpisodeIds: oldRow.supporting_episode_ids,
      firstObservedAt: now,
      lastConfirmedAt: now,
      privacyScope: oldRow.privacy_scope,
      householdId: oldRow.household_id,
      notes: parsed.data.reason ?? oldRow.notes,
    });

    await this.repo.update(userId, oldRow.id, {
      status: "superseded",
      superseded_by: replacement.id,
      last_confirmed_at: now,
    });
    await this.repo.addCorrection({
      id: "",
      user_id: userId,
      memory_id: oldRow.id,
      old_statement: oldRow.statement,
      new_statement: parsed.data.newStatement,
      status_before: oldRow.status,
      status_after: "active",
      replacement_memory_id: replacement.id,
      reason: parsed.data.reason ?? null,
      created_at: now,
    });
    await this.repo.addEvidence(userId, replacement.id, "correction", {
      previous_memory_id: oldRow.id,
    });
    await this.repo.audit(userId, "memory.correct", "semantic_memory", replacement.id, {
      superseded: oldRow.id,
    });

    return { memory: toMemory(replacement), supersededId: oldRow.id };
  }

  async reject(userId: string, raw: RejectMemoryInput): Promise<SemanticMemory> {
    const parsed = rejectMemorySchema.safeParse(raw);
    if (!parsed.success) {
      throw new MemoryError("Invalid rejection.", "validation");
    }

    const row = await this.editableMemory(userId, parsed.data.memoryId);
    const now = new Date().toISOString();

    const updated = await this.repo.update(userId, row.id, {
      status: "rejected",
      last_confirmed_at: now,
    });
    if (!updated) {
      throw new MemoryError("That memory is not here anymore.", "not-found");
    }

    await this.repo.addCorrection({
      id: "",
      user_id: userId,
      memory_id: row.id,
      old_statement: row.statement,
      new_statement: null,
      status_before: row.status,
      status_after: "rejected",
      replacement_memory_id: null,
      reason: parsed.data.reason ?? null,
      created_at: now,
    });
    await this.repo.addEvidence(userId, row.id, "correction", { rejected: true });
    await this.repo.audit(userId, "memory.reject", "semantic_memory", row.id);

    return toMemory(updated);
  }

  async remove(userId: string, raw: MemoryIdInput): Promise<void> {
    const parsed = memoryIdSchema.safeParse(raw);
    if (!parsed.success) {
      throw new MemoryError("Invalid memory id.", "validation");
    }
    await this.repo.remove(userId, parsed.data.memoryId);
    await this.repo.audit(userId, "memory.delete", "semantic_memory", parsed.data.memoryId);
  }

  async setPinned(userId: string, raw: MemoryIdInput, pinned: boolean): Promise<SemanticMemory> {
    const parsed = memoryIdSchema.safeParse(raw);
    if (!parsed.success) {
      throw new MemoryError("Invalid memory id.", "validation");
    }
    await this.editableMemory(userId, parsed.data.memoryId);
    const updated = await this.repo.update(userId, parsed.data.memoryId, {
      pinned_at: pinned ? new Date().toISOString() : null,
    });
    if (!updated) {
      throw new MemoryError("That memory is not here anymore.", "not-found");
    }
    return toMemory(updated);
  }

  /** Answers "why do you think that?" straight from the audit trail. */
  async provenance(userId: string, memoryId: string): Promise<MemoryProvenance> {
    const memory = await this.repo.getAny(userId, memoryId);
    if (!memory) {
      throw new MemoryError("That memory is not here anymore.", "not-found");
    }
    const [evidence, corrections] = await Promise.all([
      this.repo.evidence(userId, memoryId),
      this.repo.correctionsForMemory(userId, memoryId),
    ]);
    return {
      memory: toMemory(memory),
      evidence: evidence.map(toEvidence),
      corrections: corrections.map(toCorrection),
    };
  }

  async exportBundle(userId: string): Promise<MemoryExportBundle> {
    const rows = await this.repo.allForExport(userId);
    await this.repo.audit(userId, "memory.export", "semantic_memory");
    return { memories: rows.map(toMemory), exportedAt: new Date().toISOString() };
  }
}
