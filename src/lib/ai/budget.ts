import type { AssistantMessage } from "@/lib/validation/assistant";

export interface AssistantBudget {
  maxInputChars: number;
  maxMessages: number;
  maxOutputTokens: number;
  requestsPerHour: number;
}

export interface PreparedAssistantInput {
  messages: AssistantMessage[];
  trimmed: boolean;
  inputChars: number;
  budget: AssistantBudget;
}

function numberFromEnv(name: string, fallback: number, min: number, max: number): number {
  const value = Number(process.env[name]);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(value)));
}

export function getAssistantBudget(): AssistantBudget {
  return {
    maxInputChars: numberFromEnv("SOLEN_AI_MAX_INPUT_CHARS", 8000, 1000, 24000),
    maxMessages: numberFromEnv("SOLEN_AI_MAX_MESSAGES", 12, 2, 24),
    maxOutputTokens: numberFromEnv("SOLEN_AI_MAX_OUTPUT_TOKENS", 450, 100, 2000),
    requestsPerHour: numberFromEnv("SOLEN_AI_REQUESTS_PER_HOUR", 20, 1, 200),
  };
}

export function prepareAssistantInput(messages: AssistantMessage[]): PreparedAssistantInput {
  const budget = getAssistantBudget();
  const recent = messages.slice(-budget.maxMessages);
  let remaining = budget.maxInputChars;
  const prepared: AssistantMessage[] = [];
  let trimmed = recent.length !== messages.length;

  for (const message of [...recent].reverse()) {
    if (remaining <= 0) {
      trimmed = true;
      break;
    }

    const content = message.content.slice(0, remaining);
    if (content.length !== message.content.length) trimmed = true;
    prepared.unshift({ role: message.role, content });
    remaining -= content.length;
  }

  const inputChars = prepared.reduce((total, message) => total + message.content.length, 0);
  return { messages: prepared, trimmed, inputChars, budget };
}
