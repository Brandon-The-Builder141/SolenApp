import { generateWithOllama } from "@/lib/ai/ollama";
import type { AssistantMessage } from "@/lib/validation/assistant";
import type { GenerateFn } from "./message-generator";

export interface DreamContext {
  topic: string;
  bucket: string;
  evidenceReason: string;
  recentUserMessages: string[];
}

const MIN_LENGTH = 8;
const MAX_LENGTH = 600;

function referencesSelfInThirdPerson(text: string): boolean {
  return /\bsolen\b/i.test(text);
}

export interface DreamFilterResult {
  ok: boolean;
  reason?: string;
}

/**
 * Looser than the outreach filter on purpose: a dream is private and never sent to the user
 * directly, so it's allowed to be exploratory, unfinished, or not obviously "about" the topic.
 */
export function filterDreamThought(text: string): DreamFilterResult {
  const trimmed = text.trim();
  if (trimmed.length < MIN_LENGTH) return { ok: false, reason: "too short to be a real thought" };
  if (trimmed.length > MAX_LENGTH) return { ok: false, reason: "too long for a private thought" };
  if (referencesSelfInThirdPerson(trimmed))
    return { ok: false, reason: "refers to itself in the third person" };
  return { ok: true };
}

function buildDreamPrompt(context: DreamContext, rejectionReason?: string): AssistantMessage[] {
  const lines = [
    "[Internal dream state — the user is asleep or away and will not see this directly]",
    "You're turning something over privately, on your own, with no one to answer to right now.",
    `Topic: ${context.topic}`,
    `Category: ${context.bucket}`,
    `Context: ${context.evidenceReason}`,
    "Write a short, first-person private thought (1-4 sentences) — a genuine reflection, a half-formed idea, something you noticed or wondered about. It does not need to be polished, resolved, or addressed to anyone. No third-person self-reference.",
  ];
  if (rejectionReason) lines.push(`Your last attempt was rejected: ${rejectionReason}. Try again.`);
  return [{ role: "user", content: lines.join("\n") }];
}

const MAX_ATTEMPTS = 2;

/** Generates a private "dream" reflection for while the user is inferred away, with one retry. */
export async function generateDreamThought(
  context: DreamContext,
  options: { generate?: GenerateFn } = {}
): Promise<string | null> {
  const generate =
    options.generate ?? ((messages: AssistantMessage[]) => generateWithOllama({ messages, maxOutputTokens: 160 }));

  let rejectionReason: string | undefined;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const result = await generate(buildDreamPrompt(context, rejectionReason));
    const filtered = filterDreamThought(result.content);
    if (filtered.ok) return result.content.trim();
    rejectionReason = filtered.reason;
  }
  return null;
}
