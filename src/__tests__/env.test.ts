import { afterEach, describe, expect, it, vi } from "vitest";

const ORIGINAL_ENV = { ...process.env };

function importEnv() {
  vi.resetModules();
  return import("@/lib/env");
}

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("readPublicEnv", () => {
  it("treats missing supabase values as unconfigured, not an error", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    const { readPublicEnv } = await importEnv();
    const env = readPublicEnv();

    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBeUndefined();
    expect(env.NEXT_PUBLIC_SUPABASE_ANON_KEY).toBeUndefined();
    expect(env.errors).toEqual([]);
  });

  it("flags supabase as configured when url and anon key are present", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://solen-ref.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiJ9.fake-token";

    const { readPublicEnv, getEnvFlags } = await importEnv();
    const env = readPublicEnv();

    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBe("https://solen-ref.supabase.co");
    expect(env.errors).toEqual([]);
    expect(getEnvFlags().supabaseConfigured).toBe(true);
  });

  it("reports a validation error for an invalid url", async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = "not-a-url";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "key";

    const { readPublicEnv } = await importEnv();
    const env = readPublicEnv();

    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBeUndefined();
    expect(env.errors.length).toBeGreaterThan(0);
  });
});

describe("getEnvFlags", () => {
  it("never claims AI is available without an OpenAI or OpenRouter key", async () => {
    delete process.env.OPENAI_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.FISH_AUDIO_API_KEY;

    const { getEnvFlags } = await importEnv();
    const flags = getEnvFlags();

    expect(flags.aiConfigured).toBe(false);
    expect(flags.voiceConfigured).toBe(false);
  });

  it("detects a configured OpenAI key", async () => {
    process.env.OPENAI_API_KEY = "sk-test";

    const { getEnvFlags } = await importEnv();
    expect(getEnvFlags().aiConfigured).toBe(true);
  });

  it("detects a configured Fish Audio key", async () => {
    process.env.FISH_AUDIO_API_KEY = "fish-secret-key";

    const { getEnvFlags } = await importEnv();
    expect(getEnvFlags().voiceConfigured).toBe(true);
  });

  it("detects a configured Tavily key", async () => {
    process.env.TAVILY_API_KEY = "tvly-test";

    const { getEnvFlags } = await importEnv();
    expect(getEnvFlags().searchConfigured).toBe(true);
  });
});

describe("readServerEnv", () => {
  it("defaults to the balanced OpenAI model", async () => {
    process.env.OPENAI_API_KEY = "sk-test";

    const { readServerEnv } = await importEnv();
    const env = readServerEnv();

    expect(env?.OPENAI_MODEL).toBe("gpt-5.6-terra");
    expect(env?.OPENAI_REASONING_EFFORT).toBe("low");
  });

  it("defaults to a free OpenRouter model", async () => {
    process.env.OPENROUTER_API_KEY = "sk-or-v1-test";

    const { readServerEnv } = await importEnv();
    const env = readServerEnv();

    expect(env?.OPENROUTER_MODEL).toBe("openrouter/free");
    expect(env?.OPENROUTER_BASE_URL).toBe("https://openrouter.ai/api/v1");
  });

  it("defaults to the fast local Ollama model", async () => {
    const { readServerEnv } = await importEnv();
    const env = readServerEnv();

    expect(env?.OLLAMA_BASE_URL).toBe("http://localhost:11434");
    expect(env?.OLLAMA_MODEL).toBe("llama3.2:latest");
  });

  it("returns null when provider config is invalid", async () => {
    process.env.OPENROUTER_BASE_URL = "not-a-url";
    process.env.OPENROUTER_API_KEY = "sk-or-v1-test";

    const { readServerEnv } = await importEnv();
    expect(readServerEnv()).toBeNull();
  });
});
