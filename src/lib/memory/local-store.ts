import type { MemoryCandidate, MemoryTier } from "@/lib/memory/memory-classifier";

export const LOCAL_CHAT_STORAGE_KEY = "solen-assistant-messages-v2";
export const LOCAL_MEMORY_STORAGE_KEY = "solen-local-memory-items";
export const LOCAL_CONVERSATION_STORAGE_KEY = "solen-conversation-id";
export const LOCAL_DOCK_POSITION_STORAGE_KEY = "solen-dock-position";
export const LOCAL_VOICE_REPLIES_STORAGE_KEY = "solen-voice-replies";

export type LocalMemoryStatus = "pending" | "saved" | "dismissed" | "corrected";

export interface LocalMemoryItem extends MemoryCandidate {
  status: LocalMemoryStatus;
  savedAt: string | null;
  dismissedAt: string | null;
  evidenceCount?: number;
  lastSeenAt?: string;
  remoteId?: string | null;
  remoteKind?: "working_context" | "episode" | "semantic_memory" | null;
  persisted?: boolean;
  persistError?: string | null;
}

export const LOCAL_MEMORY_TIER_LABELS: Record<MemoryTier, string> = {
  short_term: "Short-term",
  episodic: "Episodic",
  long_term: "Long-term",
};

const MEMORY_CATEGORIES = new Set([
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
]);
const MEMORY_SOURCES = new Set([
  "explicit_remember",
  "working_context",
  "episode",
  "inferred_fact",
]);

function validIsoDate(value: unknown): value is string {
  return typeof value === "string" && Number.isFinite(new Date(value).getTime());
}

export function isLocalMemoryItem(item: unknown): item is LocalMemoryItem {
  if (!item || typeof item !== "object") return false;
  const value = item as Partial<LocalMemoryItem>;
  return (
    typeof value.id === "string" &&
    (value.tier === "short_term" || value.tier === "episodic" || value.tier === "long_term") &&
    typeof value.statement === "string" &&
    typeof value.category === "string" &&
    MEMORY_CATEGORIES.has(value.category) &&
    typeof value.confidence === "number" &&
    Number.isFinite(value.confidence) &&
    value.confidence >= 0 &&
    value.confidence <= 100 &&
    typeof value.source === "string" &&
    MEMORY_SOURCES.has(value.source) &&
    typeof value.reason === "string" &&
    typeof value.autoSave === "boolean" &&
    (value.status === "pending" ||
      value.status === "saved" ||
      value.status === "dismissed" ||
      value.status === "corrected") &&
    validIsoDate(value.createdAt) &&
    (value.savedAt === null || validIsoDate(value.savedAt)) &&
    (value.dismissedAt === null || validIsoDate(value.dismissedAt)) &&
    (value.evidenceCount === undefined ||
      (Number.isSafeInteger(value.evidenceCount) && value.evidenceCount > 0)) &&
    (value.lastSeenAt === undefined || validIsoDate(value.lastSeenAt))
  );
}

export function parseLocalMemoryItems(raw: string | null): LocalMemoryItem[] {
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isLocalMemoryItem).map(normalizeLocalMemoryItem);
  } catch {
    return [];
  }
}

function normalizeLocalMemoryItem(item: LocalMemoryItem): LocalMemoryItem {
  const normalized = {
    ...item,
    evidenceCount:
      Number.isSafeInteger(item.evidenceCount) && (item.evidenceCount ?? 0) > 0
        ? item.evidenceCount
        : 1,
    lastSeenAt: item.lastSeenAt ?? item.createdAt,
  };
  if (
    normalized.category === "identity" &&
    /\b(overwhelmed|stressed|exhausted|tired|rough day|anxious|angry|sad|cooked)\b/i.test(
      normalized.statement
    )
  ) {
    return { ...normalized, category: "other" };
  }

  return normalized;
}

export function localMemoryItemFromCandidate(
  candidate: MemoryCandidate,
  nowIso = new Date().toISOString()
): LocalMemoryItem {
  const status = candidate.autoSave ? "saved" : "pending";
  return {
    ...candidate,
    status,
    savedAt: status === "saved" ? nowIso : null,
    dismissedAt: null,
    evidenceCount: 1,
    lastSeenAt: nowIso,
    remoteId: null,
    remoteKind: null,
    persisted: true,
    persistError: null,
  };
}

function significantWords(statement: string) {
  const ignored = new Set([
    "a",
    "an",
    "and",
    "are",
    "for",
    "i",
    "im",
    "is",
    "it",
    "like",
    "my",
    "really",
    "that",
    "the",
    "this",
    "to",
    "very",
  ]);
  return new Set(
    statement
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((word) => (/^\d+$/.test(word) || word.length > 1) && !ignored.has(word))
  );
}

function equivalentMemory(a: LocalMemoryItem, b: MemoryCandidate) {
  if (a.tier !== b.tier || a.category !== b.category) return false;
  const left = significantWords(a.statement);
  const right = significantWords(b.statement);
  if (left.size === 0 || right.size === 0) return false;
  const leftNumbers = [...left].filter((word) => /^\d+$/.test(word));
  const rightNumbers = [...right].filter((word) => /^\d+$/.test(word));
  if (leftNumbers.join(",") !== rightNumbers.join(",")) return false;
  let overlap = 0;
  for (const word of left) if (right.has(word)) overlap += 1;
  return overlap / Math.max(left.size, right.size) >= 0.75;
}

/** Merge evidence without reviving dismissed facts or losing corrected statements. */
export function mergeMemoryCandidates(
  existing: LocalMemoryItem[],
  candidates: MemoryCandidate[],
  nowIso = new Date().toISOString()
): LocalMemoryItem[] {
  const merged = [...existing.map(normalizeLocalMemoryItem)];

  for (const candidate of candidates) {
    const index = merged.findIndex(
      (item) => item.id === candidate.id || equivalentMemory(item, candidate)
    );
    if (index < 0) {
      merged.push(localMemoryItemFromCandidate(candidate, nowIso));
      continue;
    }

    const current = merged[index];
    const recentlySeen =
      Math.abs(new Date(nowIso).getTime() - new Date(current.lastSeenAt ?? 0).getTime()) < 30_000;
    const evidenceCount = (current.evidenceCount ?? 1) + (recentlySeen ? 0 : 1);
    const explicit = candidate.source === "explicit_remember";
    const repeatedInference = candidate.source === "inferred_fact" && evidenceCount >= 2;
    const preserveCorrection = current.status === "corrected" && !explicit;
    const preserveDismissal = current.status === "dismissed" && !explicit;
    const status = preserveCorrection
      ? "corrected"
      : preserveDismissal
        ? "dismissed"
        : explicit || candidate.autoSave || repeatedInference || current.status === "saved"
          ? "saved"
          : "pending";

    merged[index] = {
      ...(preserveCorrection ? current : { ...current, ...candidate, id: current.id }),
      status,
      evidenceCount,
      lastSeenAt: nowIso,
      savedAt: status === "saved" || status === "corrected" ? (current.savedAt ?? nowIso) : null,
      dismissedAt: status === "dismissed" ? (current.dismissedAt ?? nowIso) : null,
      persisted: true,
      persistError: null,
    };
  }

  return merged;
}

const STALE_EPISODIC_MS = 14 * 24 * 60 * 60 * 1000;

export interface ArchiveStaleEpisodicResult {
  items: LocalMemoryItem[];
  archivedCount: number;
}

/**
 * Episodic candidates never auto-save (see memory-classifier.ts), so an episodic memory the user
 * never reviews sits "pending" forever. After two weeks of no review it is auto-dismissed — still
 * visible and restorable in the Memory tab, just no longer cluttering the review queue indefinitely.
 */
export function archiveStaleEpisodicMemories(
  items: LocalMemoryItem[],
  nowMs = Date.now()
): ArchiveStaleEpisodicResult {
  let archivedCount = 0;
  const next = items.map((item) => {
    if (
      item.tier !== "episodic" ||
      item.status !== "pending" ||
      nowMs - new Date(item.createdAt).getTime() < STALE_EPISODIC_MS
    ) {
      return item;
    }
    archivedCount += 1;
    return {
      ...item,
      status: "dismissed" as const,
      dismissedAt: new Date(nowMs).toISOString(),
      reason: "Auto-archived: an episodic note that sat unreviewed for two weeks.",
    };
  });
  return { items: archivedCount > 0 ? next : items, archivedCount };
}

export function localMemoryContext(
  items: LocalMemoryItem[],
  limit = 10,
  nowMs = Date.now()
): string[] {
  const shortTermMaxAgeMs = 48 * 60 * 60 * 1000;
  return items
    .filter(
      (item) =>
        (item.status === "saved" || item.status === "corrected") &&
        (item.tier !== "short_term" ||
          nowMs - new Date(item.lastSeenAt ?? item.createdAt).getTime() <= shortTermMaxAgeMs)
    )
    .sort((a, b) => (b.savedAt ?? b.createdAt).localeCompare(a.savedAt ?? a.createdAt))
    .slice(0, limit)
    .map((item) => `${LOCAL_MEMORY_TIER_LABELS[item.tier]}: ${item.statement}`);
}
