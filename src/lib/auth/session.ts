import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getEnvFlags } from "@/lib/env";

export interface SessionUser {
  id: string;
  email: string;
  displayName: string | null;
  onboarded: boolean;
}

export interface SessionState {
  configured: boolean;
  user: SessionUser | null;
}

/**
 * Resolves the current session for server components.
 * - Supabase not configured  -> { configured: false, user: null }
 * - Signed out                -> { configured: true,  user: null }
 * - Signed in (with profile)  -> { configured: true,  user }
 *
 * Pages decide their own redirects so the app degrades honestly when
 * Supabase is missing instead of redirecting into a broken auth flow.
 */
export async function getSessionState(): Promise<SessionState> {
  const flags = getEnvFlags();
  if (!flags.supabaseConfigured) {
    return { configured: false, user: null };
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return { configured: false, user: null };
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { configured: true, user: null };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, onboarded_at")
    .eq("id", user.id)
    .maybeSingle();

  return {
    configured: true,
    user: {
      id: user.id,
      email: user.email ?? "",
      displayName: profile?.display_name ?? null,
      onboarded: Boolean(profile?.onboarded_at),
    },
  };
}
