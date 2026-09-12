import type { MemoryCategory, MemorySource, MemoryStatus, PrivacyScope } from "@/types/domain";
import type { SearchMemoryInput } from "@/lib/validation/memory";

/**
 * Storage contract for the memory system. Implementation-agnostic so the
 * service can run against Supabase in production and an in-memory fake in
 * tests. Columns stay snake_case at this boundary; the service maps to
 * domain types.
 */
export interface MemoryRow {
  id: string;
  user_id: string;
  household_id: string | null;
  statement: string;
  category: MemoryCategory;
  source: MemorySource;
  status: MemoryStatus;
  confidence: number;
  supporting_episode_ids: string[];
  evidence_count: number;
  first_observed_at: string;
  last_confirmed_at: string | null;
  privacy_scope: PrivacyScope;
  superseded_by: string | null;
  notes: string | null;
  pinned_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface EvidenceRow {
  id: string;
  memory_id: string;
  episode_id: string | null;
  kind: string;
  detail: Record<string, unknown> | null;
  confirmed_at: string;
  created_at: string;
}

export interface CorrectionRow {
  id: string;
  user_id: string;
  memory_id: string | null;
  old_statement: string;
  new_statement: string | null;
  status_before: MemoryStatus;
  status_after: MemoryStatus;
  replacement_memory_id: string | null;
  reason: string | null;
  created_at: string;
}

export interface CreateMemoryRowInput {
  userId: string;
  statement: string;
  category: MemoryCategory;
  source: MemorySource;
  status: MemoryStatus;
  confidence: number;
  evidenceCount: number;
  supportingEpisodeIds: string[];
  firstObservedAt: string;
  lastConfirmedAt: string | null;
  privacyScope: PrivacyScope;
  householdId: string | null;
  notes: string | null;
}

export interface MemoryRepository {
  create(input: CreateMemoryRowInput): Promise<MemoryRow>;
  list(userId: string, search: SearchMemoryInput): Promise<MemoryRow[]>;
  get(userId: string, memoryId: string): Promise<MemoryRow | null>;
  /** Includes superseded/rejected rows, for provenance and export. */
  getAny(userId: string, memoryId: string): Promise<MemoryRow | null>;
  update(userId: string, memoryId: string, patch: Partial<MemoryRow>): Promise<MemoryRow | null>;
  remove(userId: string, memoryId: string): Promise<void>;
  evidence(userId: string, memoryId: string): Promise<EvidenceRow[]>;
  addEvidence(
    userId: string,
    memoryId: string,
    kind: string,
    detail?: Record<string, unknown>
  ): Promise<void>;
  addCorrection(record: CorrectionRow): Promise<void>;
  correctionsForMemory(userId: string, memoryId: string): Promise<CorrectionRow[]>;
  allForExport(userId: string): Promise<MemoryRow[]>;
  audit(
    userId: string,
    action: string,
    entityType: string,
    entityId?: string,
    detail?: Record<string, unknown>
  ): Promise<void>;
}

export const ACTIVE_MEMORY_STATUSES: MemoryStatus[] = ["active", "uncertain"];
