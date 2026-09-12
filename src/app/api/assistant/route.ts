import { NextRequest, NextResponse } from "next/server";
import { generateAssistantReply } from "@/lib/ai/assistant";
import { getAssistantBudget } from "@/lib/ai/budget";
import { checkHourlyLimit } from "@/lib/ai/rate-limit";
import { persistAssistantExchange } from "@/lib/conversation/persistence";
import { getSessionState } from "@/lib/auth/session";
import { getEnvFlags } from "@/lib/env";
import { classifyMemoryFromUserMessage } from "@/lib/memory/memory-classifier";
import { localMemoryContext, type LocalMemoryItem } from "@/lib/memory/local-store";
import {
  ingestPersistedMemoryCandidates,
  listPersistedLocalMemories,
} from "@/lib/memory/local-persistence";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { assistantRequestSchema } from "@/lib/validation/assistant";
import { recordChatObservation } from "@/lib/autonomy/evidence-store";
import { takeUnsurfacedDreamsForChat } from "@/lib/autonomy/dream-log";
import { registerWriteProposal } from "@/lib/tools/write-proposal-store";

function clientKey(request: NextRequest, userId?: string) {
  if (userId) return `user:${userId}`;
  return `ip:${request.headers.get("x-forwarded-for") ?? "local"}`;
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = assistantRequestSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid assistant request." }, { status: 400 });
  }

  const session = await getSessionState();
  if (session.configured && !session.user) {
    return NextResponse.json({ error: "Sign in before using Solen chat." }, { status: 401 });
  }

  const flags = getEnvFlags();
  const observationMessage = [...parsed.data.messages]
    .reverse()
    .find((message) => message.role === "user");
  if (observationMessage)
    await recordChatObservation(observationMessage.content, parsed.data.conversationId).catch(
      () => {
        console.error(
          JSON.stringify({ event: "autonomy.observation_failed", observationOnly: true })
        );
      }
    );
  const providerAllowed = true;
  const supabase = session.user ? await createServerSupabaseClient() : null;
  const memoryAnalysis = observationMessage
    ? classifyMemoryFromUserMessage(observationMessage.content)
    : { candidates: [], rejected: [] };
  let memoryItems: LocalMemoryItem[];
  try {
    memoryItems = memoryAnalysis.candidates.length
      ? await ingestPersistedMemoryCandidates(memoryAnalysis.candidates)
      : await listPersistedLocalMemories();
  } catch {
    if (memoryAnalysis.candidates.some((candidate) => candidate.source === "explicit_remember")) {
      return NextResponse.json(
        { error: "I couldn't save that memory locally, so I won't pretend I remembered it." },
        { status: 500 }
      );
    }
    memoryItems = [];
  }
  const persistedMemoryContext = localMemoryContext(memoryItems, 20);
  // Weave in anything Solen privately thought about while the user was away, then mark it surfaced.
  const dreams = observationMessage ? await takeUnsurfacedDreamsForChat().catch(() => []) : [];
  const dreamContext = dreams.map(
    (dream) => `Private thought while you were away (mention it naturally if relevant, don't recite it verbatim): ${dream.content}`
  );
  const memoryContext = [
    ...new Set([...persistedMemoryContext, ...dreamContext, ...parsed.data.localMemoryContext]),
  ].slice(0, 20);
  const budget = getAssistantBudget();
  const limit = flags.aiConfigured
    ? checkHourlyLimit(clientKey(request, session.user?.id), budget.requestsPerHour)
    : null;

  if (limit && !limit.allowed) {
    return NextResponse.json(
      {
        error: "Solen is pausing AI requests for this hour.",
        resetAt: limit.resetAt,
      },
      { status: 429 }
    );
  }

  let reply;
  try {
    reply = await generateAssistantReply({
      messages: parsed.data.messages,
      userName: session.user?.displayName,
      providerAllowed,
      memoryContext,
      preferredProvider: parsed.data.preferredProvider,
      preferredModel: parsed.data.preferredModel,
      confirmedMemorySave: memoryAnalysis.candidates.find(
        (candidate) => candidate.source === "explicit_remember"
      )?.statement,
    });
  } catch (error) {
    const providerError =
      error instanceof Error ? error.message.replace(/sk-[a-zA-Z0-9_-]+/g, "[redacted-key]") : "";
    return NextResponse.json(
      {
        error:
          providerError && !providerError.includes("API_KEY")
            ? providerError
            : parsed.data.preferredProvider === "openai"
              ? "OpenAI is selected, but it is not connected on the server."
              : "OpenRouter is selected, but it is not connected on the server.",
      },
      { status: 503 }
    );
  }

  if (reply.writeProposal) {
    try {
      await registerWriteProposal(reply.writeProposal);
    } catch {
      return NextResponse.json(
        { error: "Solen could not prepare a safe write approval. No file was changed." },
        { status: 500 }
      );
    }
  }

  const latestUserMessage = [...parsed.data.messages]
    .reverse()
    .find((message) => message.role === "user")?.content;
  const conversationId =
    session.user && supabase && latestUserMessage
      ? await persistAssistantExchange({
          client: supabase,
          userId: session.user.id,
          conversationId: parsed.data.conversationId,
          userMessage: latestUserMessage,
          assistantMessage: reply.content,
        }).catch(() => parsed.data.conversationId ?? null)
      : (parsed.data.conversationId ?? null);

  return NextResponse.json({
    ...reply,
    memoryItems,
    conversationId,
    persisted: Boolean(session.user && supabase && conversationId),
    rateLimit: {
      remaining: limit?.remaining ?? budget.requestsPerHour,
      resetAt: limit?.resetAt ?? null,
    },
  });
}
