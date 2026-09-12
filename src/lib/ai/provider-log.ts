export function logProviderEvent(
  event: "request_started" | "request_succeeded" | "request_failed",
  details: {
    provider: "openai" | "openrouter" | "ollama";
    model: string;
    status?: number;
    reason?: string;
    messageCount?: number;
  }
) {
  if (process.env.NODE_ENV === "production") return;

  const sanitizedReason = details.reason
    ?.replace(/sk-[a-zA-Z0-9_-]+/g, "[redacted-key]")
    .slice(0, 180);

  console.info("[solen-ai]", {
    event,
    provider: details.provider,
    model: details.model,
    status: details.status,
    reason: sanitizedReason,
    messageCount: details.messageCount,
  });
}
