export interface ExistingSemanticMemory {
  id: string;
  statement: string;
  category: string;
  confidence: number;
}

export type SemanticMemoryWriteAction = "save" | "skip" | "merge";

export interface SemanticMemoryWriteDecision {
  action: SemanticMemoryWriteAction;
  matchId?: string;
  mergedStatement?: string;
  similarity: number;
}

const IGNORED_WORDS = new Set([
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

function significantWords(statement: string): Set<string> {
  return new Set(
    statement
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((word) => (/^\d+$/.test(word) || word.length > 1) && !IGNORED_WORDS.has(word))
  );
}

function lexicalSimilarity(a: string, b: string): number {
  const left = significantWords(a);
  const right = significantWords(b);
  if (left.size === 0 || right.size === 0) return 0;
  let overlap = 0;
  for (const word of left) if (right.has(word)) overlap += 1;
  return overlap / Math.max(left.size, right.size);
}

/** Prefer whichever statement is not a substring of the other and reads as more specific (longer). */
function mergeStatementText(existingStatement: string, incomingStatement: string): string {
  const existing = existingStatement.trim();
  const incoming = incomingStatement.trim();
  if (existing.toLowerCase().includes(incoming.toLowerCase())) return existing;
  if (incoming.toLowerCase().includes(existing.toLowerCase())) return incoming;
  return incoming.length >= existing.length ? incoming : existing;
}

const MERGE_SIMILARITY_THRESHOLD = 0.8;

/**
 * Decides whether a newly classified memory statement should be saved as a new
 * semantic memory, skipped as an exact duplicate, or merged into the closest
 * existing statement in the same category. Only compares within category so an
 * unrelated fact never absorbs evidence from a different kind of statement.
 */
export function prepareSemanticMemoryWrite(
  existing: ExistingSemanticMemory[],
  candidateStatement: string,
  candidateCategory: string
): SemanticMemoryWriteDecision {
  const normalizedCandidate = candidateStatement.trim().toLowerCase();
  let best: { item: ExistingSemanticMemory; score: number } | null = null;

  for (const item of existing) {
    if (item.category !== candidateCategory) continue;
    if (item.statement.trim().toLowerCase() === normalizedCandidate) {
      return { action: "skip", matchId: item.id, similarity: 1 };
    }
    const score = lexicalSimilarity(item.statement, candidateStatement);
    if (!best || score > best.score) best = { item, score };
  }

  if (best && best.score >= MERGE_SIMILARITY_THRESHOLD) {
    return {
      action: "merge",
      matchId: best.item.id,
      mergedStatement: mergeStatementText(best.item.statement, candidateStatement),
      similarity: best.score,
    };
  }

  return { action: "save", similarity: best?.score ?? 0 };
}
