import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { readServerEnv } from "@/lib/env";

/**
 * Admin Supabase client with the service role.
 *
 * SERVER-ONLY. Bypasses RLS — use only inside server code for
 * maintenance operations that RLS cannot express (account deletion,
 * data export). Never expose to the client, never call from route
 * handlers acting on user requests unless explicitly authorized.
 */
export function createAdminClient() {
  const env = readServerEnv();

  if (!env?.SUPABASE_SERVICE_ROLE_KEY) {
    return null;
  }

  return createSupabaseClient(
    env.NEXT_PUBLIC_SUPABASE_URL!,
    env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );
}