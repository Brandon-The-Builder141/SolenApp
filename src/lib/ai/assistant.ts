import { prepareAssistantInput } from "@/lib/ai/budget";
import { localAssistantFallback } from "@/lib/ai/fallback";
import { routeLocalModel, type LocalModelRole } from "@/lib/ai/local-orchestrator";
import type { AiProviderOption } from "@/lib/ai/model-options";
import { generateWithOpenAI, type OpenAIUsage } from "@/lib/ai/openai";
import { generateWithOllama, type OllamaUsage } from "@/lib/ai/ollama";
import { generateWithOpenRouter, type OpenRouterUsage } from "@/lib/ai/openrouter";
import { logProviderEvent } from "@/lib/ai/provider-log";
import { recordUsageEvent } from "@/lib/ai/cost-tracking";
import {
  backendHealthStatus,
  isBackendHealthy,
  markBackendUnhealthy,
  type CloudProvider,
} from "@/lib/ai/backend-health";
import { readServerEnv } from "@/lib/env";
import {
  detectReadOnlyToolIntent,
  executeReadOnlyTool,
  type ToolExecution,
} from "@/lib/tools/read-only-files";
import { detectAssistantToolIntent, executeAssistantTool } from "@/lib/tools/assistant-tools";
import { applyAutonomyReflexIntent, detectAutonomyReflexIntent } from "@/lib/autonomy/reflex-intent";
import { detectWriteProposalIntent, type WriteProposal } from "@/lib/tools/write-proposals";
import type { AssistantMessage } from "@/lib/validation/assistant";

export type AssistantMode = "provider" | "local-fallback" | "tool";
export type AssistantProvider = "openai" | "openrouter" | "ollama" | "local";

export interface AssistantReply {
  mode: AssistantMode;
  provider: AssistantProvider;
  model: string;
  content: string;
  trimmed: boolean;
  inputChars: number;
  usage?: OpenAIUsage | OpenRouterUsage | OllamaUsage;
  costControls: {
    maxMessages: number;
    maxInputChars: number;
    maxOutputTokens: number;
  };
  memoryContextCount: number;
  fallbackFrom?: string;
  localModelRole?: LocalModelRole;
  localModelReason?: string;
  toolExecutions?: ToolExecution[];
  writeProposal?: WriteProposal;
}

export async function generateAssistantReply({
  messages,
  userName,
  providerAllowed,
  memoryContext = [],
  preferredProvider = "local",
  preferredModel,
  confirmedMemorySave,
}: {
  messages: AssistantMessage[];
  userName?: string | null;
  providerAllowed: boolean;
  memoryContext?: string[];
  preferredProvider?: AiProviderOption;
  preferredModel?: string;
  confirmedMemorySave?: string;
}): Promise<AssistantReply> {
  const prepared = prepareAssistantInput(messages);
  const costControls = {
    maxMessages: prepared.budget.maxMessages,
    maxInputChars: prepared.budget.maxInputChars,
    maxOutputTokens: prepared.budget.maxOutputTokens,
  };
  const toolExecutions: ToolExecution[] = [];
  const writeProposalResult = detectWriteProposalIntent(prepared.messages);
  const writeProposal = writeProposalResult?.proposal;
  const toolIntent = detectReadOnlyToolIntent(prepared.messages);
  const assistantToolIntent = detectAssistantToolIntent(prepared.messages);
  const effectiveMemoryContext = [...memoryContext];
  const unhandledSetupRequest = detectUnhandledSetupRequest(prepared.messages);

  // Schedule facts and confirmations must come from storage, never model narration.
  const latestText =
    [...prepared.messages].reverse().find((item) => item.role === "user")?.content ?? "";
  const autonomyReflexIntent = detectAutonomyReflexIntent(latestText);
  if (autonomyReflexIntent) {
    const content = await applyAutonomyReflexIntent(autonomyReflexIntent);
    return {
      mode: "tool",
      provider: "local",
      model: "autonomy-reflex",
      content,
      trimmed: prepared.trimmed,
      inputChars: prepared.inputChars,
      costControls,
      memoryContextCount: memoryContext.length,
      toolExecutions: [
        {
          name: `autonomy_${autonomyReflexIntent.name}`,
          input:
            autonomyReflexIntent.name === "snooze_all"
              ? { durationMs: autonomyReflexIntent.durationMs }
              : {},
          ok: true,
          summary: content,
          content,
        },
      ],
    };
  }

  const scheduleRequest = /\b(?:remind\s+me|reminders?|timers?|schedule)\b/i.test(latestText);
  if (
    assistantToolIntent?.name.startsWith("schedule_") ||
    (!assistantToolIntent && scheduleRequest && !writeProposalResult && !toolIntent)
  ) {
    let content =
      "I haven't changed any reminders. Tell me what to remind you about and when, for example: remind me to take a break in 30 minutes.";
    if (assistantToolIntent) {
      try {
        const result = await executeAssistantTool(assistantToolIntent);
        toolExecutions.push(result);
        content = result.ok
          ? result.name === "schedule_list"
            ? result.content
            : result.summary
          : `I couldn't complete that: ${result.summary}`;
      } catch (error) {
        const message =
          error instanceof Error ? error.message : "The reminder store is unavailable.";
        content = `I couldn't complete that reminder request: ${message}`;
        toolExecutions.push({
          name: assistantToolIntent.name,
          input: {},
          ok: false,
          summary: message,
          content: "",
        });
      }
    }
    return {
      mode: "tool",
      provider: "local",
      model: "schedule-tools",
      content,
      trimmed: prepared.trimmed,
      inputChars: prepared.inputChars,
      costControls,
      memoryContextCount: memoryContext.length,
      toolExecutions,
    };
  }

  if (confirmedMemorySave) {
    const result: ToolExecution = {
      name: "memory_save",
      input: { statement: confirmedMemorySave },
      ok: true,
      summary: "Saved to local memory.",
      content: confirmedMemorySave,
    };
    return {
      mode: "tool",
      provider: "local",
      model: "memory-tools",
      content: "Got it. I'll remember that.",
      trimmed: prepared.trimmed,
      inputChars: prepared.inputChars,
      costControls,
      memoryContextCount: memoryContext.length,
      toolExecutions: [result],
    };
  }

  const memoryListRequest =
    /\b(?:what|which|list|show|tell me)\b.{0,40}\b(?:remember|memory|memories)\b/i.test(
      latestText
    ) || /\bwhat do you know about me\b/i.test(latestText);
  if (memoryListRequest) {
    const statements = memoryContext
      .filter((item) => /^(?:Short-term|Episodic|Long-term):\s*/i.test(item))
      .map((item) => item.replace(/^(?:Short-term|Episodic|Long-term):\s*/i, "").trim())
      .filter(Boolean);
    const content = statements.length
      ? `Here's what I actually have saved:\n${statements.map((item) => `- ${item}`).join("\n")}`
      : "I don't have anything saved about you yet.";
    return {
      mode: "tool",
      provider: "local",
      model: "memory-tools",
      content,
      trimmed: prepared.trimmed,
      inputChars: prepared.inputChars,
      costControls,
      memoryContextCount: memoryContext.length,
      toolExecutions: [
        {
          name: "memory_list",
          input: {},
          ok: true,
          summary: statements.length
            ? `Found ${statements.length} saved memories.`
            : "No saved memories.",
          content: statements.join("\n"),
        },
      ],
    };
  }

  if (writeProposalResult) {
    effectiveMemoryContext.push(
      writeProposal
        ? `Pending write proposal: ${writeProposalResult.summary}. Do not say the file was written. Tell the user it is ready for approval.`
        : `Write proposal needed more information: ${writeProposalResult.summary}`
    );
  }

  if (assistantToolIntent && !writeProposalResult) {
    try {
      const toolResult = await executeAssistantTool(assistantToolIntent);
      toolExecutions.push(toolResult);
      effectiveMemoryContext.push(
        toolResult.name === "web_search"
          ? `Tavily web search result: ${toolResult.summary}
Use these results to answer naturally. Mention uncertainty if the results are thin. Include source links when you use specific facts.
${toolResult.content}`
          : `Assistant tool result (${toolResult.name}): ${toolResult.summary}\n${toolResult.content}`
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "Assistant tool failed.";
      toolExecutions.push({
        name: assistantToolIntent.name,
        input: {},
        ok: false,
        summary: message,
        content: "",
      });
      effectiveMemoryContext.push(
        `Assistant tool failed (${assistantToolIntent.name}): ${message}`
      );
    }
  }

  if (toolIntent && !writeProposalResult && !assistantToolIntent) {
    try {
      const toolResult = await executeReadOnlyTool(toolIntent);
      toolExecutions.push(toolResult);
      effectiveMemoryContext.push(
        `Read-only tool result (${toolResult.name}): ${toolResult.summary}\n${toolResult.content}`
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "Read-only tool failed.";
      toolExecutions.push({
        name: toolIntent.name,
        input: {
          path: toolIntent.path ?? ".",
          query: toolIntent.query ?? "",
        },
        ok: false,
        summary: message,
        content: "",
      });
      effectiveMemoryContext.push(`Read-only tool failed (${toolIntent.name}): ${message}`);
    }
  }

  if (unhandledSetupRequest && !writeProposalResult && !assistantToolIntent && !toolIntent) {
    effectiveMemoryContext.push(
      `Capability setup request was not executed: ${unhandledSetupRequest}. Do not claim it is set up. Briefly say what is currently possible and give the next concrete step.`
    );
  }

  if (!providerAllowed) {
    return {
      mode: "local-fallback",
      provider: "local",
      model: "deterministic",
      content: localAssistantFallback(
        prepared.messages,
        "provider calls require sign-in setup",
        effectiveMemoryContext
      ),
      trimmed: prepared.trimmed,
      inputChars: prepared.inputChars,
      costControls,
      memoryContextCount: effectiveMemoryContext.length,
      toolExecutions,
      writeProposal,
    };
  }

  const env = readServerEnv();

  async function replyFromOllama(model?: string, fallbackFrom?: string): Promise<AssistantReply> {
    const route = model ? null : routeLocalModel(prepared.messages);
    const result = await generateWithOllama({
      messages: prepared.messages,
      userName,
      memoryContext: effectiveMemoryContext,
      maxOutputTokens: prepared.budget.maxOutputTokens,
      model: model ?? route?.model,
    });
    await recordUsageEvent({ provider: "ollama", model: result.model, usage: result.usage }).catch(
      () => {}
    );

    return {
      mode: "provider",
      provider: "ollama",
      model: result.model,
      content: result.content,
      trimmed: prepared.trimmed,
      inputChars: prepared.inputChars,
      usage: result.usage,
      costControls,
      memoryContextCount: effectiveMemoryContext.length,
      fallbackFrom: fallbackFrom ?? result.fallbackFrom,
      localModelRole: route?.role,
      localModelReason: route?.reason,
      toolExecutions,
      writeProposal,
    };
  }

  if (preferredProvider === "local") {
    return replyFromOllama();
  }

  if (!env?.OPENAI_API_KEY && !env?.OPENROUTER_API_KEY) {
    return replyFromOllama();
  }

  try {
    if (!env) {
      return replyFromOllama();
    }

    if (preferredProvider === "openai" && !env.OPENAI_API_KEY) {
      logProviderEvent("request_failed", {
        provider: "openai",
        model: preferredModel ?? env.OPENAI_MODEL,
        reason: "OpenAI is selected but not configured",
        messageCount: prepared.messages.length,
      });
      throw new Error("OpenAI is selected, but OPENAI_API_KEY is not set on the server.");
    }

    if (preferredProvider === "openrouter" && !env.OPENROUTER_API_KEY) {
      logProviderEvent("request_failed", {
        provider: "openrouter",
        model: preferredModel ?? env.OPENROUTER_MODEL,
        reason: "OpenRouter is selected but not configured",
        messageCount: prepared.messages.length,
      });
      throw new Error("OpenRouter is selected, but OPENROUTER_API_KEY is not set on the server.");
    }

    const provider: CloudProvider =
      preferredProvider === "openrouter" && env.OPENROUTER_API_KEY ? "openrouter" : "openai";

    if (!isBackendHealthy(provider)) {
      const cooldown = backendHealthStatus().find((entry) => entry.provider === provider);
      throw new Error(cooldown?.reason ?? `${provider} is temporarily unavailable.`);
    }

    let result: Awaited<ReturnType<typeof generateWithProvider>>;
    try {
      result = await generateWithProvider({
        provider,
        messages: prepared.messages,
        userName,
        memoryContext: effectiveMemoryContext,
        maxOutputTokens: prepared.budget.maxOutputTokens,
        model: preferredModel,
        env,
      });
    } catch (callError) {
      markBackendUnhealthy(
        provider,
        callError instanceof Error ? callError.message : "provider failed"
      );
      throw callError;
    }
    await recordUsageEvent({ provider, model: result.model, usage: result.usage }).catch(() => {});

    return {
      mode: "provider",
      provider,
      model: result.model,
      content: result.content,
      trimmed: prepared.trimmed,
      inputChars: prepared.inputChars,
      usage: result.usage,
      costControls,
      memoryContextCount: effectiveMemoryContext.length,
      toolExecutions,
      writeProposal,
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "provider failed";

    if (preferredProvider === "openai" && env.OPENROUTER_API_KEY && isBackendHealthy("openrouter")) {
      try {
        const result = await generateWithProvider({
          provider: "openrouter",
          messages: prepared.messages,
          userName,
          memoryContext: effectiveMemoryContext,
          maxOutputTokens: prepared.budget.maxOutputTokens,
          env,
        });
        await recordUsageEvent({
          provider: "openrouter",
          model: result.model,
          usage: result.usage,
        }).catch(() => {});

        return {
          mode: "provider",
          provider: "openrouter",
          model: result.model,
          content: result.content,
          trimmed: prepared.trimmed,
          inputChars: prepared.inputChars,
          usage: result.usage,
          costControls,
          memoryContextCount: effectiveMemoryContext.length,
          toolExecutions,
          writeProposal,
        };
      } catch (fallbackError) {
        markBackendUnhealthy(
          "openrouter",
          fallbackError instanceof Error ? fallbackError.message : "provider failed"
        );
        throw new Error(reason);
      }
    }

    return replyFromOllama(undefined, reason);
  }
}

function detectUnhandledSetupRequest(messages: AssistantMessage[]) {
  const latest = [...messages].reverse().find((message) => message.role === "user")?.content ?? "";
  if (!/\b(set up|setup|turn on|enable|wire up|activate)\b/i.test(latest)) return null;

  if (/\b(voice|mic|microphone|speech|call|listening)\b/i.test(latest)) {
    return "voice mode";
  }

  if (/\b(file|files|folder|workspace|safe file|write mode|read mode)\b/i.test(latest)) {
    return "file mode";
  }

  if (/\b(memory|remembering|long-term|short-term|episodic)\b/i.test(latest)) {
    return "memory mode";
  }

  return null;
}

async function generateWithProvider({
  provider,
  messages,
  userName,
  memoryContext,
  maxOutputTokens,
  model,
  env,
}: {
  provider: Exclude<AssistantProvider, "local">;
  messages: AssistantMessage[];
  userName?: string | null;
  memoryContext: string[];
  maxOutputTokens: number;
  model?: string;
  env: ReturnType<typeof readServerEnv>;
}) {
  if (provider === "openai") {
    if (!env) throw new Error("OpenAI is not configured.");
    return generateWithOpenAI({
      messages,
      userName,
      memoryContext,
      maxOutputTokens,
      model,
      env,
    });
  }

  if (provider === "ollama") {
    return generateWithOllama({
      messages,
      userName,
      memoryContext,
      maxOutputTokens,
      model,
    });
  }

  return generateWithOpenRouter({
    messages,
    userName,
    memoryContext,
    maxOutputTokens,
    model,
  });
}
