import { z } from "zod";

/**
 * Central environment validation for Solen.
 *
 * Public (`NEXT_PUBLIC_*`) values are safe to read anywhere and gate
 * client features (Supabase access). Secret values (provider keys) are
 * only read on the server, never referenced from client components, so
 * they can never be bundled into the browser.
 *
 * All accessors are functions so tests can reset process.env and
 * re-import this module without caching surprises.
 */

const optionalUrl = z.preprocess(
  (v) => (v === "" || v === undefined || v === null ? undefined : v),
  z.string().url().optional()
);

const optionalSecret = z.preprocess(
  (v) => (v === "" || v === undefined || v === null ? undefined : v),
  z.string().min(1).optional()
);

export const publicEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optionalSecret,
});

export const serverEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optionalSecret,
  SUPABASE_SERVICE_ROLE_KEY: optionalSecret,
  OPENAI_API_KEY: optionalSecret,
  OPENAI_MODEL: z.string().min(1).default("gpt-5.6-terra"),
  OPENAI_REASONING_EFFORT: z
    .enum(["none", "minimal", "low", "medium", "high", "xhigh", "max"])
    .default("low"),
  OLLAMA_BASE_URL: z.string().url().default("http://localhost:11434"),
  OLLAMA_MODEL: z.string().min(1).default("llama3.2:latest"),
  OPENROUTER_API_KEY: optionalSecret,
  TAVILY_API_KEY: optionalSecret,
  FISH_AUDIO_API_KEY: optionalSecret,
  OPENROUTER_MODEL: z.string().min(1).default("openrouter/free"),
  OPENROUTER_BASE_URL: z.string().url().default("https://openrouter.ai/api/v1"),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

export interface EnvFlags {
  appConfigured: boolean;
  supabaseConfigured: boolean;
  aiConfigured: boolean;
  voiceConfigured: boolean;
  searchConfigured: boolean;
}

const PUBLIC_PLACEHOLDER: PublicEnv = {};

/** Read and validate the public (client-safe) environment. */
export function readPublicEnv(): PublicEnv & { errors: string[] } {
  const result = publicEnvSchema.safeParse({
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });

  if (result.success) {
    return { ...result.data, errors: [] };
  }

  return {
    ...PUBLIC_PLACEHOLDER,
    errors: result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`),
  };
}

/**
 * Read and validate the full environment including secrets.
 * Server-only usage. Returns null on invalid configuration so callers
 * can degrade gracefully instead of crashing the app.
 */
export function readServerEnv(): (ServerEnv & { errors: string[] }) | null {
  const result = serverEnvSchema.safeParse({
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    OPENAI_MODEL: process.env.OPENAI_MODEL,
    OPENAI_REASONING_EFFORT: process.env.OPENAI_REASONING_EFFORT,
    OLLAMA_BASE_URL: process.env.OLLAMA_BASE_URL,
    OLLAMA_MODEL: process.env.OLLAMA_MODEL,
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY,
    TAVILY_API_KEY: process.env.TAVILY_API_KEY,
    FISH_AUDIO_API_KEY: process.env.FISH_AUDIO_API_KEY,
    OPENROUTER_MODEL: process.env.OPENROUTER_MODEL,
    OPENROUTER_BASE_URL: process.env.OPENROUTER_BASE_URL,
  });

  if (result.success) {
    return { ...result.data, errors: [] };
  }

  return null;
}

/** Convenience flags used by UI to show honest setup state. */
export function getEnvFlags(): EnvFlags {
  const publicEnv = readPublicEnv();
  const serverEnv = readServerEnv();

  return {
    appConfigured: Boolean(publicEnv.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_APP_URL),
    supabaseConfigured: Boolean(
      publicEnv.NEXT_PUBLIC_SUPABASE_URL && publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY
    ),
    aiConfigured: Boolean(serverEnv?.OPENAI_API_KEY || serverEnv?.OPENROUTER_API_KEY),
    voiceConfigured: Boolean(serverEnv?.FISH_AUDIO_API_KEY),
    searchConfigured: Boolean(serverEnv?.TAVILY_API_KEY),
  };
}
