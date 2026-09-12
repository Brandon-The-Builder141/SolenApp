import { buildSolenSystemPrompt } from "@/lib/ai/solen-persona";
import { logProviderEvent } from "@/lib/ai/provider-log";
import { readServerEnv } from "@/lib/env";
import type { AssistantMessage } from "@/lib/validation/assistant";

export interface OllamaUsage {
  prompt_tokens?: number;
  completion_tokens?: number;
  total_tokens?: number;
}

export interface OllamaResult {
  content: string;
  model: string;
  fallbackFrom?: string;
  usage?: OllamaUsage;
}

interface OllamaResponse {
  message?: {
    content?: string;
    thinking?: string;
  };
  prompt_eval_count?: number;
  eval_count?: number;
}

const OLLAMA_FALLBACK_MODEL = "llama3.2:latest";
const OLLAMA_TIMEOUT_MS = 45_000;
const QWEN3_MODEL = "qwen3:latest";
const QWEN3_TIMEOUT_MS = 90_000;
const MUSE_GLIMMER_MODEL = "muse-glimmer:latest";
const MUSE_GLIMMER_TIMEOUT_MS = 150_000;
const QWEN3_VL_MODEL = "qwen3-vl:4b";
const QWEN3_VL_TIMEOUT_MS = 90_000;

function optionsForModel(model: string, maxOutputTokens: number) {
  const baseOptions = {
    num_predict: Math.max(maxOutputTokens, 220),
    temperature: 0.55,
  };

  if (model === QWEN3_MODEL) {
    return {
      think: false,
      options: {
        ...baseOptions,
        num_ctx: 4096,
        num_predict: Math.max(maxOutputTokens, 260),
        temperature: 0.4,
        stop: ["<|im_end|>"],
      },
    };
  }

  if (model === QWEN3_VL_MODEL) {
    return {
      think: false,
      options: {
        ...baseOptions,
        num_ctx: 2048,
        num_predict: Math.max(maxOutputTokens, 320),
        temperature: 0.35,
        stop: ["<|im_end|>"],
      },
    };
  }

  if (model !== MUSE_GLIMMER_MODEL) return { options: baseOptions };

  return {
    think: false,
    options: {
      ...baseOptions,
      num_ctx: 2048,
      num_predict: Math.max(maxOutputTokens, 320),
      temperature: 0.35,
      stop: ["<|im_end|>"],
    },
  };
}

function timeoutForModel(model: string) {
  if (model === QWEN3_MODEL) return QWEN3_TIMEOUT_MS;
  if (model === QWEN3_VL_MODEL) return QWEN3_VL_TIMEOUT_MS;
  return model === MUSE_GLIMMER_MODEL ? MUSE_GLIMMER_TIMEOUT_MS : OLLAMA_TIMEOUT_MS;
}

function cleanOllamaContent(content: string): string {
  return content
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/^Thinking Process:[\s\S]*?(?:\n\n|$)/i, "")
    .trim();
}

export async function generateWithOllama({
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
}): Promise<OllamaResult> {
  const env = readServerEnv();
  const baseUrl = env?.OLLAMA_BASE_URL ?? "http://localhost:11434";
  const selectedModel = model ?? env?.OLLAMA_MODEL ?? "llama3.2:latest";
  return generateWithSpecificOllamaModel({
    baseUrl,
    model: selectedModel,
    messages,
    userName,
    memoryContext,
    maxOutputTokens,
  }).catch(async (error) => {
    if (selectedModel === OLLAMA_FALLBACK_MODEL) throw error;

    logProviderEvent("request_failed", {
      provider: "ollama",
      model: selectedModel,
      reason: `falling back to ${OLLAMA_FALLBACK_MODEL}: ${
        error instanceof Error ? error.message : "unknown local model failure"
      }`,
      messageCount: messages.length,
    });

    const fallbackResult = await generateWithSpecificOllamaModel({
      baseUrl,
      model: OLLAMA_FALLBACK_MODEL,
      messages,
      userName,
      memoryContext,
      maxOutputTokens,
    });
    return { ...fallbackResult, fallbackFrom: selectedModel };
  });
}

async function generateWithSpecificOllamaModel({
  baseUrl,
  model,
  messages,
  userName,
  memoryContext,
  maxOutputTokens,
}: {
  baseUrl: string;
  model: string;
  messages: AssistantMessage[];
  userName?: string | null;
  memoryContext?: string[];
  maxOutputTokens: number;
}): Promise<OllamaResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutForModel(model));
  const modelOptions = optionsForModel(model, maxOutputTokens);

  logProviderEvent("request_started", {
    provider: "ollama",
    model,
    messageCount: messages.length,
  });

  const response = await fetch(`${baseUrl}/api/chat`, {
    method: "POST",
    signal: controller.signal,
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      model,
      ...modelOptions,
      messages: [
        { role: "system", content: buildSolenSystemPrompt(userName, memoryContext) },
        ...messages.map((message) => ({ role: message.role, content: message.content })),
      ],
      stream: false,
    }),
  }).finally(() => clearTimeout(timeout));

  const data = (await response.json().catch(() => ({}))) as OllamaResponse;

  if (!response.ok) {
    logProviderEvent("request_failed", {
      provider: "ollama",
      model,
      status: response.status,
      reason: `HTTP ${response.status}`,
      messageCount: messages.length,
    });
    throw new Error(`Ollama failed with ${response.status}.`);
  }

  const content = cleanOllamaContent(data.message?.content ?? "");
  if (!content) {
    logProviderEvent("request_failed", {
      provider: "ollama",
      model,
      reason: "empty response",
      messageCount: messages.length,
    });
    throw new Error("Ollama returned an empty response.");
  }

  logProviderEvent("request_succeeded", {
    provider: "ollama",
    model,
    status: response.status,
    messageCount: messages.length,
  });

  return {
    content,
    model,
    usage: {
      prompt_tokens: data.prompt_eval_count,
      completion_tokens: data.eval_count,
      total_tokens:
        typeof data.prompt_eval_count === "number" && typeof data.eval_count === "number"
          ? data.prompt_eval_count + data.eval_count
          : undefined,
    },
  };
}
