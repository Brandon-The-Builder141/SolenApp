export type CloudProvider = "openai" | "openrouter";

interface UnhealthyEntry {
  reason: string;
  untilMs: number;
}

const RETRY_AFTER_MS = 60 * 60 * 1000;

// Process-lifetime memory: a provider that just failed shouldn't be hit again
// on every subsequent message until its cooldown elapses. Local Ollama is the
// guaranteed life-support fallback and is intentionally never tracked here.
const unhealthy = new Map<CloudProvider, UnhealthyEntry>();

export function markBackendUnhealthy(
  provider: CloudProvider,
  reason: string,
  nowMs = Date.now()
): void {
  unhealthy.set(provider, { reason, untilMs: nowMs + RETRY_AFTER_MS });
}

export function markBackendHealthy(provider: CloudProvider): void {
  unhealthy.delete(provider);
}

export function isBackendHealthy(provider: CloudProvider, nowMs = Date.now()): boolean {
  const entry = unhealthy.get(provider);
  if (!entry) return true;
  if (nowMs >= entry.untilMs) {
    unhealthy.delete(provider);
    return true;
  }
  return false;
}

export interface BackendHealthStatus {
  provider: CloudProvider;
  reason: string;
  retryAtMs: number;
}

export function backendHealthStatus(nowMs = Date.now()): BackendHealthStatus[] {
  return [...unhealthy.entries()]
    .filter(([, entry]) => nowMs < entry.untilMs)
    .map(([provider, entry]) => ({ provider, reason: entry.reason, retryAtMs: entry.untilMs }));
}

/** Test-only: clears all tracked cooldowns so specs don't leak state between cases. */
export function resetBackendHealthForTests(): void {
  unhealthy.clear();
}
