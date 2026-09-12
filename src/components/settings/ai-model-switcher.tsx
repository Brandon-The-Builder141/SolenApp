"use client";

import { Bot, Cpu, KeyRound } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  DEFAULT_AI_PROVIDER,
  DEFAULT_LOCAL_MODEL,
  DEFAULT_OPENAI_MODEL,
  DEFAULT_OPENROUTER_MODEL,
  normalizeOpenRouterModel,
  LOCAL_AI_PROVIDER_STORAGE_KEY,
  LOCAL_OLLAMA_MODEL_STORAGE_KEY,
  LOCAL_OPENAI_MODEL_STORAGE_KEY,
  LOCAL_OPENROUTER_MODEL_STORAGE_KEY,
  type AiProviderOption,
  isAiProviderOption,
  isSupportedAiModel,
  modelOptionsForProvider,
} from "@/lib/ai/model-options";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

export interface AiModelPreference {
  provider: AiProviderOption;
  localModel: string;
  openaiModel: string;
  openrouterModel: string;
}

export const DEFAULT_AI_MODEL_PREFERENCE: AiModelPreference = {
  provider: DEFAULT_AI_PROVIDER,
  localModel: DEFAULT_LOCAL_MODEL,
  openaiModel: DEFAULT_OPENAI_MODEL,
  openrouterModel: DEFAULT_OPENROUTER_MODEL,
};

function readPreference(): AiModelPreference {
  if (typeof window === "undefined") return DEFAULT_AI_MODEL_PREFERENCE;

  const provider = window.localStorage.getItem(LOCAL_AI_PROVIDER_STORAGE_KEY);
  const localModel =
    window.localStorage.getItem(LOCAL_OLLAMA_MODEL_STORAGE_KEY) ?? DEFAULT_LOCAL_MODEL;
  const openaiModel =
    window.localStorage.getItem(LOCAL_OPENAI_MODEL_STORAGE_KEY) ?? DEFAULT_OPENAI_MODEL;
  const openrouterModel = normalizeOpenRouterModel(
    window.localStorage.getItem(LOCAL_OPENROUTER_MODEL_STORAGE_KEY) ?? DEFAULT_OPENROUTER_MODEL);

  return {
    provider: isAiProviderOption(provider) ? provider : DEFAULT_AI_PROVIDER,
    localModel: isSupportedAiModel("local", localModel) ? localModel : DEFAULT_LOCAL_MODEL,
    openaiModel: isSupportedAiModel("openai", openaiModel) ? openaiModel : DEFAULT_OPENAI_MODEL,
    openrouterModel: isSupportedAiModel("openrouter", openrouterModel)
      ? openrouterModel
      : DEFAULT_OPENROUTER_MODEL,
  };
}

function writePreference(preference: AiModelPreference) {
  if (typeof window === "undefined") return;

  window.localStorage.setItem(LOCAL_AI_PROVIDER_STORAGE_KEY, preference.provider);
  window.localStorage.setItem(LOCAL_OLLAMA_MODEL_STORAGE_KEY, preference.localModel);
  window.localStorage.setItem(LOCAL_OPENAI_MODEL_STORAGE_KEY, preference.openaiModel);
  window.localStorage.setItem(LOCAL_OPENROUTER_MODEL_STORAGE_KEY, preference.openrouterModel);
}

export function useAiModelPreference() {
  const [preference, setPreference] = useState<AiModelPreference>(DEFAULT_AI_MODEL_PREFERENCE);
  const hydratedRef = useRef(false);

  useEffect(() => {
    queueMicrotask(() => {
      setPreference(readPreference());
      hydratedRef.current = true;
    });
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    writePreference(preference);
  }, [preference]);

  return [preference, setPreference] as const;
}

export function AiModelSwitcher({
  preference,
  onChange,
  compact = false,
  className,
}: {
  preference: AiModelPreference;
  onChange: (preference: AiModelPreference) => void;
  compact?: boolean;
  className?: string;
}) {
  const providerModels = useMemo(
    () => modelOptionsForProvider(preference.provider),
    [preference.provider]
  );
  const selectedModel =
    preference.provider === "local"
      ? preference.localModel
      : preference.provider === "openai"
        ? preference.openaiModel
        : preference.openrouterModel;

  function updateProvider(provider: AiProviderOption) {
    onChange({ ...preference, provider });
  }

  function updateModel(model: string) {
    onChange(
      preference.provider === "openai"
        ? { ...preference, openaiModel: model }
        : preference.provider === "local"
          ? { ...preference, localModel: model }
          : { ...preference, openrouterModel: model }
    );
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <Tabs
        value={preference.provider}
        onValueChange={(value) => updateProvider(value as AiProviderOption)}
      >
        <TabsList
          className={
            compact
              ? "h-9 rounded-xl bg-white/[0.085] p-1 shadow-[inset_0_1px_0_oklch(1_0_0_/_16%)] ring-1 ring-white/16 backdrop-blur-2xl"
              : undefined
          }
        >
          <TabsTrigger value="local" className="gap-1.5 rounded-lg px-2">
            <Cpu className="size-3.5" />
            Local
          </TabsTrigger>
          <TabsTrigger value="openai" className="gap-1.5 rounded-lg px-2">
            <KeyRound className="size-3.5" />
            OpenAI
          </TabsTrigger>
          <TabsTrigger value="openrouter" className="gap-1.5 rounded-lg px-2">
            <Bot className="size-3.5" />
            <span className="hidden sm:inline">OpenRouter</span>
            <span className="sm:hidden">Router</span>
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <Select value={selectedModel} onValueChange={updateModel}>
        <SelectTrigger
          aria-label="Choose Solen model"
          size="sm"
          className={
            compact ? "w-56 rounded-lg border-0 bg-white/7 ring-1 ring-white/9" : "min-w-64"
          }
        >
          <SelectValue placeholder="Choose model" />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectLabel>
              {preference.provider === "local"
                ? "Local Ollama"
                : preference.provider === "openai"
                  ? "OpenAI"
                  : "OpenRouter free"}
            </SelectLabel>
            {providerModels.map((model) => (
              <SelectItem key={model.id} value={model.id}>
                <span className="flex flex-col">
                  <span>{model.label}</span>
                  <span className="text-xs text-muted-foreground">{model.note}</span>
                </span>
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
}
