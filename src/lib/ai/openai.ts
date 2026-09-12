import OpenAI from "openai";
import type { ResponseUsage } from "openai/resources/responses/responses";
import { logProviderEvent } from "@/lib/ai/provider-log";
import { buildSolenSystemPrompt } from "@/lib/ai/solen-persona";
import { readServerEnv, type ServerEnv } from "@/lib/env";
import type { AssistantMessage } from "@/lib/validation/assistant";

export interface OpenAIUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

export interface OpenAIResult {
  content: string;
  model: string;
  usage?: OpenAIUsage;
}

function usageFromResponse(usage?: ResponseUsage) {
  if (!usage) return undefined;

  return {
    prompt_tokens: usage.input_tokens,
    completion_tokens: usage.output_tokens,
    total_tokens: usage.total_tokens,
  };
}

export async function generateWithOpenAI({
  messages,
  userName,
  memoryContext,
  maxOutputTokens,
  model,
  env = readServerEnv(),
}: {
  messages: AssistantMessage[];
  userName?: string | null;
  memoryContext?: string[];
  maxOutputTokens: number;
  model?: string;
  env?: (ServerEnv & { errors: string[] }) | null;
}): Promise<OpenAIResult> {
  if (!env?.OPENAI_API_KEY) {
    throw new Error("OpenAI is not configured.");
  }

  const selectedModel = model ?? env.OPENAI_MODEL;
  const client = new OpenAI({
    apiKey: env.OPENAI_API_KEY,
    timeout: 20_000,
    maxRetries: 1,
  });

  logProviderEvent("request_started", {
    provider: "openai",
    model: selectedModel,
    messageCount: messages.length,
  });

  let response;
  try {
    response = await client.responses.create({
      model: selectedModel,
      instructions: buildSolenSystemPrompt(userName, memoryContext),
      input: messages.map((message) => ({
        role: message.role,
        content: message.content,
      })),
      max_output_tokens: maxOutputTokens,
      reasoning: { effort: env.OPENAI_REASONING_EFFORT },
      metadata: { app: "solen" },
    });
  } catch (error) {
    logProviderEvent("request_failed", {
      provider: "openai",
      model: selectedModel,
      reason: error instanceof Error ? error.message : "unknown OpenAI failure",
      messageCount: messages.length,
    });
    throw error;
  }

  const content = response.output_text.trim();
  if (!content) {
    logProviderEvent("request_failed", {
      provider: "openai",
      model: selectedModel,
      reason: "empty response",
      messageCount: messages.length,
    });
    throw new Error("OpenAI returned an empty response.");
  }

  logProviderEvent("request_succeeded", {
    provider: "openai",
    model: selectedModel,
    messageCount: messages.length,
  });

  return {
    content,
    model: selectedModel,
    usage: usageFromResponse(response.usage),
  };
}
