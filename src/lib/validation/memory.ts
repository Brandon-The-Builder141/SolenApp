import { z } from "zod";
import {
  type EvidenceKind,
  type MemoryCategory,
  type MemorySource,
  type MemoryStatus,
  type PrivacyScope,
} from "@/types/domain";

/**
 * Validation schemas for the memory system. Every boundary where memory
 * enters the system (user input, AI tool calls, imports) must pass the
 * matching schema before it is persisted.
 */

export const MEMORY_CATEGORIES = [
  "preference",
  "fact",
  "event",
  "routine",
  "goal",
  "relationship",
  "identity",
  "health",
  "food",
  "work",
  "household",
  "other",
] as const satisfies readonly MemoryCategory[];

export const MEMORY_STATUSES = [
  "active",
  "uncertain",
  "superseded",
  "rejected",
] as const satisfies readonly MemoryStatus[];

export const MEMORY_SOURCES = [
  "user",
  "assistant_observation",
  "assistant_infer",
  "import",
  "correction",
] as const satisfies readonly MemorySource[];

export const PRIVACY_SCOPES = [
  "private",
  "household_shared",
] as const satisfies readonly PrivacyScope[];

export const EVIDENCE_KINDS = [
  "explicit_confirmation",
  "user_statement",
  "assistant_observation",
  "import",
  "correction",
] as const satisfies readonly EvidenceKind[];

export const MEMORY_TIERS = ["short_term", "episodic", "long_term"] as const;

export const MEMORY_DECISION_SOURCES = [
  "explicit_remember",
  "working_context",
  "episode",
  "inferred_fact",
] as const;

const trimmedNonEmpty = (field: string) =>
  z.string().trim().min(1, `${field} cannot be empty`).max(1000, `${field} is too long`);

/** Statements users create for themselves. */
export const createMemorySchema = z.object({
  statement: trimmedNonEmpty("statement"),
  category: z.enum(MEMORY_CATEGORIES).default("fact"),
  privacyScope: z.enum(PRIVACY_SCOPES).default("private"),
  notes: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .or(z.literal("").transform(() => undefined)),
});

export type CreateMemoryInput = z.infer<typeof createMemorySchema>;

/** Correcting an existing memory. */
export const correctMemorySchema = z.object({
  memoryId: z.string().uuid(),
  newStatement: trimmedNonEmpty("newStatement"),
  reason: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .or(z.literal("").transform(() => undefined)),
});

export type CorrectMemoryInput = z.infer<typeof correctMemorySchema>;

/** Rejecting ("that's wrong" / "forget that") keeps an auditable trail. */
export const rejectMemorySchema = z.object({
  memoryId: z.string().uuid(),
  reason: z
    .string()
    .trim()
    .max(1000)
    .optional()
    .or(z.literal("").transform(() => undefined)),
});

export type RejectMemoryInput = z.infer<typeof rejectMemorySchema>;

export const searchMemorySchema = z.object({
  q: z
    .string()
    .trim()
    .max(200)
    .optional()
    .or(z.literal("").transform(() => undefined)),
  category: z.enum(MEMORY_CATEGORIES).optional(),
  status: z.enum(MEMORY_STATUSES).optional(),
  limit: z.number().int().min(1).max(100).default(50),
});

export type SearchMemoryInput = z.infer<typeof searchMemorySchema>;

/** Targeting a single memory by id (pin, delete, inspect). */
export const memoryIdSchema = z.object({
  memoryId: z.string().uuid(),
});

export type MemoryIdInput = z.infer<typeof memoryIdSchema>;

/** Structured tool result the assistant may hold, before any DB write. */
export const proposedMemorySchema = createMemorySchema.extend({
  statement: trimmedNonEmpty("statement"),
  confidence: z.number().int().min(0).max(100).default(50),
});

export type ProposedMemory = z.infer<typeof proposedMemorySchema>;

export const approvedMemoryCandidateSchema = z.object({
  id: z.string().trim().min(1).max(120),
  tier: z.enum(MEMORY_TIERS),
  statement: trimmedNonEmpty("statement"),
  category: z.enum(MEMORY_CATEGORIES),
  confidence: z.number().int().min(0).max(100),
  source: z.enum(MEMORY_DECISION_SOURCES),
  reason: z.string().trim().min(1).max(1000),
  autoSave: z.boolean(),
  createdAt: z.string().datetime(),
});

export const commitMemoryCandidateSchema = z.object({
  candidate: approvedMemoryCandidateSchema,
  conversationId: z.string().uuid().optional().nullable(),
});

export type ApprovedMemoryCandidate = z.infer<typeof approvedMemoryCandidateSchema>;
export type CommitMemoryCandidateInput = z.infer<typeof commitMemoryCandidateSchema>;
