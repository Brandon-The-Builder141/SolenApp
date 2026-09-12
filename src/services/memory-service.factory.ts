import { createServerSupabaseClient } from "@/lib/supabase/server";
import { MemoryError, MemoryService } from "@/services/memory-service";
import { SupabaseMemoryRepository } from "@/repositories/memory-repository.supabase";

/**
 * Production factory: binds the service to Supabase with the request's
 * session. Throws MemoryError("db-unavailable") when Supabase is missing so
 * callers can degrade honestly.
 */
export async function createMemoryService(): Promise<MemoryService> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    throw new MemoryError("Solen is not connected to Supabase.", "db-unavailable");
  }
  return new MemoryService(new SupabaseMemoryRepository(supabase));
}
