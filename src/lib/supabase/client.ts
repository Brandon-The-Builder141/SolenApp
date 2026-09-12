import { createBrowserClient } from "@supabase/ssr";
import { readPublicEnv } from "@/lib/env";

/**
 * Browser Supabase client. RLS is enforced end-to-end with the user's
 * session; no service role ever touches this client.
 */
export function createClient() {
  const env = readPublicEnv();
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "Solen is not connected to Supabase. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to your environment."
    );
  }

  return createBrowserClient(url, anonKey);
}
