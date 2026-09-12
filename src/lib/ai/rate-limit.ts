interface WindowState {
  startedAt: number;
  count: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: string;
}

const windows = new Map<string, WindowState>();
const WINDOW_MS = 60 * 60 * 1000;

export function checkHourlyLimit(key: string, limit: number, now = Date.now()): RateLimitResult {
  const current = windows.get(key);
  const active =
    current && current.startedAt + WINDOW_MS > now ? current : { startedAt: now, count: 0 };

  if (active.count >= limit) {
    windows.set(key, active);
    return {
      allowed: false,
      remaining: 0,
      resetAt: new Date(active.startedAt + WINDOW_MS).toISOString(),
    };
  }

  active.count += 1;
  windows.set(key, active);

  return {
    allowed: true,
    remaining: Math.max(0, limit - active.count),
    resetAt: new Date(active.startedAt + WINDOW_MS).toISOString(),
  };
}

export function resetAssistantRateLimitsForTests() {
  windows.clear();
}
