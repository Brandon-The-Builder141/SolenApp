"use client";

import { CheckCircle2, CircleAlert, FlaskConical } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AiModelSwitcher, useAiModelPreference } from "@/components/settings/ai-model-switcher";

export function AiSettingsPanel({
  openaiConfigured,
  openrouterConfigured,
}: {
  openaiConfigured: boolean;
  openrouterConfigured: boolean;
}) {
  const [preference, setPreference] = useAiModelPreference();
  const [diagnostic, setDiagnostic] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  const selectedModel =
    preference.provider === "local"
      ? preference.localModel
      : preference.provider === "openai"
        ? preference.openaiModel
        : preference.openrouterModel;

  async function testProvider() {
    setTesting(true);
    setDiagnostic(null);

    try {
      const response = await fetch("/api/diagnostics/provider", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ provider: preference.provider, model: selectedModel }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        provider?: string;
        model?: string;
        latencyMs?: number;
        preview?: string;
        error?: string;
      };

      if (!response.ok || !data.ok) throw new Error(data.error ?? "Provider test failed.");
      setDiagnostic(
        `${data.provider} answered with ${data.model} in ${data.latencyMs}ms: ${data.preview}`
      );
    } catch (error) {
      setDiagnostic(error instanceof Error ? error.message : "Provider test failed.");
    } finally {
      setTesting(false);
    }
  }

  return (
    <Card>
      <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle>Conversation Model</CardTitle>
          <CardDescription>
            Choose which backend Solen talks through. Local Ollama is the dependable default;
            OpenRouter and OpenAI stay available when their keys work.
          </CardDescription>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={testProvider}
          disabled={testing}
          className="gap-1.5"
        >
          <FlaskConical className="size-4" />
          Test Provider
        </Button>
      </CardHeader>
      <CardContent className="space-y-5">
        <AiModelSwitcher preference={preference} onChange={setPreference} />
        {diagnostic ? (
          <p className="rounded-lg bg-white/[0.055] p-3 text-sm text-muted-foreground ring-1 ring-white/12">
            {diagnostic}
          </p>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-border p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-sm font-medium">Local</span>
              <Badge>Ready</Badge>
            </div>
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
              Solen can answer through your local Ollama models without cloud credits.
            </p>
          </div>

          <div className="rounded-lg border border-border p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-sm font-medium">OpenAI</span>
              <Badge variant={openaiConfigured ? "default" : "outline"}>
                {openaiConfigured ? "Ready" : "Needs key"}
              </Badge>
            </div>
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              {openaiConfigured ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
              ) : (
                <CircleAlert className="mt-0.5 size-4 shrink-0" />
              )}
              {openaiConfigured
                ? "Solen can use the OpenAI Responses backend."
                : "Add a server-side OpenAI key, then restart the dev server."}
            </p>
          </div>

          <div className="rounded-lg border border-border p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-sm font-medium">OpenRouter</span>
              <Badge variant={openrouterConfigured ? "default" : "outline"}>
                {openrouterConfigured ? "Ready" : "Optional"}
              </Badge>
            </div>
            <p className="flex items-start gap-2 text-sm text-muted-foreground">
              {openrouterConfigured ? (
                <CheckCircle2 className="mt-0.5 size-4 shrink-0" />
              ) : (
                <CircleAlert className="mt-0.5 size-4 shrink-0" />
              )}
              {openrouterConfigured
                ? "OpenRouter is available for the free-model tab and fallback."
                : "Add a server-side OpenRouter key if you want the free-model fallback live."}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
