export const AI_PROVIDER_OPTIONS = ["local", "openrouter", "openai"] as const;

export type AiProviderOption = (typeof AI_PROVIDER_OPTIONS)[number];

export interface AiModelOption {
  id: string;
  label: string;
  note: string;
}

export const DEFAULT_AI_PROVIDER: AiProviderOption = "local";
export const DEFAULT_LOCAL_MODEL = "llama3.2:latest";
export const DEFAULT_OPENAI_MODEL = "gpt-5.6-terra";
export const DEFAULT_OPENROUTER_MODEL = "openrouter/free";

export function normalizeOpenRouterModel(model: string): string {
  return model === "minimax/minimax-m3:free" ? DEFAULT_OPENROUTER_MODEL : model;
}

export const LOCAL_MODELS: AiModelOption[] = [
  { id: "llama3.2:latest", label: "Llama 3.2", note: "Fast local companion chat" },
  { id: "qwen3:latest", label: "Qwen3", note: "Local orchestrator and reasoning" },
  { id: "qwen2.5-coder:7b", label: "Qwen Coder 7B", note: "Local coding specialist" },
  { id: "qwen3-vl:4b", label: "Qwen3 VL 4B", note: "Local vision-agent specialist" },
  { id: "muse-glimmer:latest", label: "Muse Glimmer", note: "Large local model" },
  { id: "llava:latest", label: "LLaVA", note: "Older local vision model" },
  {
    id: "joe-speedboat/Gemma-4-Uncensored-HauhauCS-Aggressive:e4b",
    label: "Gemma 4",
    note: "Local thinking model",
  },
];

export const OPENAI_MODELS: AiModelOption[] = [
  { id: "gpt-5.6-terra", label: "GPT-5.6 Terra", note: "Balanced daily conversation" },
  { id: "gpt-5.6-luna", label: "GPT-5.6 Luna", note: "Lower-cost, faster volume" },
  { id: "gpt-5.6-sol", label: "GPT-5.6 Sol", note: "Strongest reasoning" },
  { id: "gpt-5.5", label: "GPT-5.5", note: "Previous frontier model" },
  { id: "gpt-5.4-mini", label: "GPT-5.4 Mini", note: "Lightweight fallback" },
];

export const OPENROUTER_FREE_MODELS: AiModelOption[] = [
  {
    id: "openrouter/free",
    label: "Free Model Router",
    note: "Routes to available free models",
  },
  {
    id: "google/gemma-4-31b-it:free",
    label: "Gemma 4 31B",
    note: "Free model; availability and rate limits vary",
  },
];

export const LOCAL_AI_PROVIDER_STORAGE_KEY = "solen-ai-provider-v2";
export const LOCAL_OLLAMA_MODEL_STORAGE_KEY = "solen-ollama-model";
export const LOCAL_OPENAI_MODEL_STORAGE_KEY = "solen-openai-model";
export const LOCAL_OPENROUTER_MODEL_STORAGE_KEY = "solen-openrouter-model";

export function modelOptionsForProvider(provider: AiProviderOption) {
  if (provider === "local") return LOCAL_MODELS;
  return provider === "openai" ? OPENAI_MODELS : OPENROUTER_FREE_MODELS;
}

export function defaultModelForProvider(provider: AiProviderOption) {
  if (provider === "local") return DEFAULT_LOCAL_MODEL;
  return provider === "openai" ? DEFAULT_OPENAI_MODEL : DEFAULT_OPENROUTER_MODEL;
}

export function isAiProviderOption(value: unknown): value is AiProviderOption {
  return typeof value === "string" && AI_PROVIDER_OPTIONS.includes(value as AiProviderOption);
}

export function isSupportedAiModel(provider: AiProviderOption, model: string) {
  return modelOptionsForProvider(provider).some((option) => option.id === model);
}
