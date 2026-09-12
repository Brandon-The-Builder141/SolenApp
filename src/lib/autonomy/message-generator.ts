import { generateWithOllama } from "@/lib/ai/ollama";
import type { AssistantMessage } from "@/lib/validation/assistant";

export interface ProactiveMessageContext {
  topic: string;
  bucket: string;
  evidenceReason: string;
  /** Most recent real user message contents, for continuity and generic-phrasing detection. */
  recentUserMessages: string[];
}

export type GenerateFn = (messages: AssistantMessage[]) => Promise<{ content: string }>;

const GENERIC_PATTERNS = [
  /just (?:wanted to |checking in )?(?:check(?:ing)? in|see how you'?re doing)/i,
  /i hope (?:you'?re|this finds you) (?:doing )?well/i,
  /how(?:'s| is) (?:everything|it all|it) going/i,
  /i (?:was |'ve been )?thinking about you/i,
  /^hey,? (?:just )?(?:wanted to|checking)/i,
  /is there anything (?:i can|you need)/i,
  /^just popping in/i,
];

const MIN_LENGTH = 12;
const MAX_LENGTH = 480;

function significantWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((word) => word.length > 3)
  );
}

function isFirstPerson(text: string): boolean {
  return /\b(i|i'm|im|i've|ive|i'll|ill|my|me)\b/i.test(text);
}

function referencesSelfInThirdPerson(text: string): boolean {
  return /\bsolen\b/i.test(text);
}

function overlapsTopicOrConversation(text: string, context: ProactiveMessageContext): boolean {
  const normalized = text.toLowerCase();
  const topicWords = significantWords(context.topic);
  if ([...topicWords].some((word) => normalized.includes(word))) return true;
  if (context.recentUserMessages.length === 0) return true;
  const recentWords = new Set(context.recentUserMessages.flatMap((m) => [...significantWords(m)]));
  return [...significantWords(text)].some((word) => recentWords.has(word));
}

export interface MessageFilterResult {
  ok: boolean;
  reason?: string;
}

/** Self-critique gate: rejects generic, misvoiced, or unmoored proactive drafts before they reach the user. */
export function filterProactiveMessage(
  text: string,
  context: ProactiveMessageContext
): MessageFilterResult {
  const trimmed = text.trim();
  if (trimmed.length < MIN_LENGTH) return { ok: false, reason: "too short to say anything real" };
  if (trimmed.length > MAX_LENGTH) return { ok: false, reason: "too long for a proactive nudge" };
  if (!isFirstPerson(trimmed)) return { ok: false, reason: "not written in first person" };
  if (referencesSelfInThirdPerson(trimmed))
    return { ok: false, reason: "refers to itself in the third person" };
  if (GENERIC_PATTERNS.some((pattern) => pattern.test(trimmed)))
    return { ok: false, reason: "generic filler opener" };
  if (!overlapsTopicOrConversation(trimmed, context))
    return { ok: false, reason: "no overlap with the topic or recent conversation" };
  return { ok: true };
}

function buildGenerationPrompt(
  context: ProactiveMessageContext,
  rejectionReason?: string
): AssistantMessage[] {
  const lines = [
    "[Internal autonomy trigger, not a message from the user]",
    "You are reaching out on your own initiative, not replying to something just said.",
    `Topic: ${context.topic}`,
    `Category: ${context.bucket}`,
    `Why now: ${context.evidenceReason}`,
    "Write exactly one short message (1-3 sentences), first person, that actually references this specific topic. No generic openers like 'just checking in' or 'I hope you're doing well'. No third-person self-reference. It should read like you have something real to say, not a notification.",
  ];
  if (rejectionReason) {
    lines.push(`Your last attempt was rejected: ${rejectionReason}. Try again, more specific.`);
  }
  return [{ role: "user", content: lines.join("\n") }];
}

const MAX_ATTEMPTS = 2;

/** Generates a proactive message and runs it through a self-critique retry before returning it. */
export async function generateProactiveMessage(
  context: ProactiveMessageContext,
  options: { generate?: GenerateFn } = {}
): Promise<string | null> {
  const generate =
    options.generate ?? ((messages: AssistantMessage[]) => generateWithOllama({ messages, maxOutputTokens: 160 }));

  let rejectionReason: string | undefined;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const result = await generate(buildGenerationPrompt(context, rejectionReason));
    const filtered = filterProactiveMessage(result.content, context);
    if (filtered.ok) return result.content.trim();
    rejectionReason = filtered.reason;
  }
  return null;
}
