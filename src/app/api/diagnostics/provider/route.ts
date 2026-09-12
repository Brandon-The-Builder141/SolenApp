import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { generateWithOllama } from "@/lib/ai/ollama";
import { generateWithOpenAI } from "@/lib/ai/openai";
import { generateWithOpenRouter } from "@/lib/ai/openrouter";
import { readServerEnv } from "@/lib/env";
import { AI_PROVIDER_OPTIONS, isSupportedAiModel } from "@/lib/ai/model-options";

const providerDiagnosticSchema = z.object({
  provider: z.enum(AI_PROVIDER_OPTIONS),
  model: z.string().trim().min(1).max(180),
});

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = providerDiagnosticSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Invalid provider diagnostic request." }, { status: 400 });
  }

  const { provider, model } = parsed.data;
  if (!isSupportedAiModel(provider, model)) {
    return NextResponse.json({ ok: false, error: "Unsupported model for selected provider." }, { status: 400 });
  }

  const startedAt = Date.now();
  try {
    const result =
      provider === "local"
        ? await generateWithOllama({
            messages: [{ role: "user", content: "Reply with only: OK." }],
            maxOutputTokens: 20,
            model,
          })
        : provider === "openai"
          ? await generateWithOpenAI({
              messages: [{ role: "user", content: "Reply with only: OK." }],
              maxOutputTokens: 20,
              model,
              env: readServerEnv(),
            })
          : await generateWithOpenRouter({
              messages: [{ role: "user", content: "Reply with only: OK." }],
              maxOutputTokens: 20,
              model,
            });

    return NextResponse.json({
      ok: true,
      provider,
      requestedModel: model,
      model: result.model,
      latencyMs: Date.now() - startedAt,
      preview: result.content.slice(0, 220),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message.replace(/sk-[a-zA-Z0-9_-]+/g, "[redacted-key]") : "Provider test failed.";
    return NextResponse.json(
      {
        ok: false,
        provider,
        requestedModel: model,
        latencyMs: Date.now() - startedAt,
        error: message,
      },
      { status: 502 }
    );
  }
}
