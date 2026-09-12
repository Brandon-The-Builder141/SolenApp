import { afterEach, describe, expect, it } from "vitest";
import {
  backendHealthStatus,
  isBackendHealthy,
  markBackendHealthy,
  markBackendUnhealthy,
  resetBackendHealthForTests,
} from "@/lib/ai/backend-health";

afterEach(() => resetBackendHealthForTests());

describe("backend health cooldown", () => {
  it("is healthy until marked otherwise", () => {
    expect(isBackendHealthy("openai")).toBe(true);
    expect(backendHealthStatus()).toEqual([]);
  });

  it("stays unhealthy until the cooldown elapses, then self-heals", () => {
    markBackendUnhealthy("openai", "rate limited", 1_000);
    expect(isBackendHealthy("openai", 1_000)).toBe(false);
    expect(isBackendHealthy("openai", 1_000 + 59 * 60000)).toBe(false);
    expect(isBackendHealthy("openai", 1_000 + 60 * 60000)).toBe(true);
    // Once the cooldown elapses it clears itself rather than staying flagged forever.
    expect(backendHealthStatus(1_000 + 60 * 60000)).toEqual([]);
  });

  it("tracks providers independently and reports reason plus retry time", () => {
    markBackendUnhealthy("openai", "down", 1_000);
    expect(isBackendHealthy("openrouter", 1_000)).toBe(true);
    expect(backendHealthStatus(1_000)).toEqual([
      { provider: "openai", reason: "down", retryAtMs: 1_000 + 60 * 60000 },
    ]);
  });

  it("clears a cooldown immediately via markBackendHealthy", () => {
    markBackendUnhealthy("openrouter", "timeout", 1_000);
    markBackendHealthy("openrouter");
    expect(isBackendHealthy("openrouter", 1_000)).toBe(true);
  });
});
