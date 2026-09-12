import { buildSolenSystemPrompt } from "@/lib/ai/solen-persona";
import { logProviderEvent } from "@/lib/ai/provider-log";
import { readServerEnv } from "@/lib/env";
import { normalizeOpenRouterModel } from "./model-options";
import type { AssistantMessage } from "@/lib/validation/assistant";

export interface OpenRouterUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

export interface OpenRouterResult {
  content: string;
  model: string;
  usage?: OpenRouterUsage;
}

interface OpenRouterResponse {
  model?: string;
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
  usage?: OpenRouterUsage;
  error?: {
    message?: string;
  };
}

export async function generateWithOpenRouter({
  messages,
  userName,
  memoryContext,
  maxOutputTokens,
  model,
}: {
  messages: AssistantMessage[];
  userName?: string | null;
  memoryContext?: string[];
  maxOutputTokens: number;
  model?: string;
}): Promise<OpenRouterResult> {
  const env = readServerEnv();
  if (!env?.OPENROUTER_API_KEY) {
    throw new Error("OpenRouter is not configured.");
  }

  const selectedModel = normalizeOpenRouterModel(model ?? env.OPENROUTER_MODEL);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);

  logProviderEvent("request_started", {
    provider: "openrouter",
    model: selectedModel,
    messageCount: messages.length,
  });

  const response = await fetch(`${env.OPENROUTER_BASE_URL}/chat/completions`, {
    method: "POST",
    signal: controller.signal,
    headers: {
      authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
      "content-type": "application/json",
      "http-referer": env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
      "x-title": "Solen",
    },
    body: JSON.stringify({
      model: selectedModel,
      messages: [
        { role: "system", content: buildSolenSystemPrompt(userName, memoryContext) },
        ...messages.map((message) => ({ role: message.role, content: message.content })),
      ],
      max_tokens: maxOutputTokens,
      temperature: 0.35,
    }),
  }).finally(() => clearTimeout(timeout));

  const data = (await response.json().catch(() => ({}))) as OpenRouterResponse;

  if (!response.ok) {
    logProviderEvent("request_failed", {
      provider: "openrouter",
      model: selectedModel,
      status: response.status,
      reason: data.error?.message ?? `HTTP ${response.status}`,
      messageCount: messages.length,
    });
    throw new Error(data.error?.message ?? `OpenRouter failed with ${response.status}.`);
  }

  const content = data.choices?.[0]?.message?.content?.trim();
  if (!content) {
    logProviderEvent("request_failed", {
      provider: "openrouter",
      model: selectedModel,
      status: response.status,
      reason: "empty response",
      messageCount: messages.length,
    });
    throw new Error("OpenRouter returned an empty response.");
  }

  logProviderEvent("request_succeeded", {
    provider: "openrouter",
    model: selectedModel,
    status: response.status,
    messageCount: messages.length,
  });

  return { content, model: data.model ?? selectedModel, usage: data.usage };
}
