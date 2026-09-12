import type { CorrectionRow, EvidenceRow, MemoryRow } from "@/repositories/memory-repository";
import type { SemanticMemory } from "@/types/domain";

/** Row (snake_case DB) → domain (camelCase) mapping helpers. */

export function toMemory(row: MemoryRow): SemanticMemory {
  return {
    id: row.id,
    userId: row.user_id,
    householdId: row.household_id,
    statement: row.statement,
    category: row.category,
    source: row.source,
    status: row.status,
    confidence: row.confidence,
    supportingEpisodeIds: row.supporting_episode_ids,
    evidenceCount: row.evidence_count,
    firstObservedAt: row.first_observed_at,
    lastConfirmedAt: row.last_confirmed_at,
    privacyScope: row.privacy_scope,
    supersededBy: row.superseded_by,
    notes: row.notes,
    pinnedAt: row.pinned_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface EvidenceView {
  id: string;
  kind: string;
  detail: Record<string, unknown> | null;
  episodeId: string | null;
  confirmedAt: string;
}

export interface CorrectionView {
  id: string;
  oldStatement: string;
  newStatement: string | null;
  statusBefore: string;
  statusAfter: string;
  replacementMemoryId: string | null;
  reason: string | null;
  createdAt: string;
}

export function toEvidence(row: EvidenceRow): EvidenceView {
  return {
    id: row.id,
    kind: row.kind,
    detail: row.detail,
    episodeId: row.episode_id,
    confirmedAt: row.confirmed_at,
  };
}

export function toCorrection(row: CorrectionRow): CorrectionView {
  return {
    id: row.id,
    oldStatement: row.old_statement,
    newStatement: row.new_statement,
    statusBefore: row.status_before,
    statusAfter: row.status_after,
    replacementMemoryId: row.replacement_memory_id,
    reason: row.reason,
    createdAt: row.created_at,
  };
}
