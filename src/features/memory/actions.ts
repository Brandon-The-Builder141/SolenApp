"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { CreateMemoryInput } from "@/lib/validation/memory";
import { MemoryError, type MemoryProvenance } from "@/services/memory-service";
import type { SemanticMemory } from "@/types/domain";

export interface MemoryActionResult {
  error?: string;
  created?: boolean;
  memory?: SemanticMemory;
  provenance?: MemoryProvenance;
  supersededId?: string;
}

async function requireUserId(): Promise<string | null> {
  const supabase = await createServerSupabaseClient();
  if (!supabase) return null;
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) return null;
  return user.id;
}

function messageFor(error: unknown): string {
  if (error instanceof MemoryError) return error.message;
  return "Something went wrong saving that. Try again.";
}

export async function createMemoryAction(
  _prev: MemoryActionResult,
  formData: FormData
): Promise<MemoryActionResult> {
  const userId = await requireUserId();
  if (!userId) return { error: "You need to be signed in first." };

  const { createMemoryService } = await import("@/services/memory-service.factory");
  const service = await createMemoryService().catch(() => null);
  if (!service) return { error: "Solen is not connected to Supabase." };

  try {
    const memory = await service.create(userId, {
      statement: String(formData.get("statement") ?? ""),
      category: String(formData.get("category") ?? "fact") as CreateMemoryInput["category"],
      privacyScope: "private",
      notes: String(formData.get("notes") ?? ""),
    });
    revalidatePath("/memory");
    return { created: true, memory };
  } catch (error) {
    return { error: messageFor(error) };
  }
}

export async function correctMemoryAction(
  _prev: MemoryActionResult,
  formData: FormData
): Promise<MemoryActionResult> {
  const userId = await requireUserId();
  if (!userId) return { error: "You need to be signed in first." };

  const { createMemoryService } = await import("@/services/memory-service.factory");
  const service = await createMemoryService().catch(() => null);
  if (!service) return { error: "Solen is not connected to Supabase." };

  try {
    const result = await service.correct(userId, {
      memoryId: String(formData.get("memoryId") ?? ""),
      newStatement: String(formData.get("newStatement") ?? ""),
      reason: String(formData.get("reason") ?? ""),
    });
    revalidatePath("/memory");
    return { memory: result.memory, supersededId: result.supersededId };
  } catch (error) {
    return { error: messageFor(error) };
  }
}

export async function rejectMemoryAction(
  _prev: MemoryActionResult,
  formData: FormData
): Promise<MemoryActionResult> {
  const userId = await requireUserId();
  if (!userId) return { error: "You need to be signed in first." };

  const { createMemoryService } = await import("@/services/memory-service.factory");
  const service = await createMemoryService().catch(() => null);
  if (!service) return { error: "Solen is not connected to Supabase." };

  try {
    const memory = await service.reject(userId, {
      memoryId: String(formData.get("memoryId") ?? ""),
      reason: String(formData.get("reason") ?? "Rejected in memory view"),
    });
    revalidatePath("/memory");
    return { memory };
  } catch (error) {
    return { error: messageFor(error) };
  }
}

export async function deleteMemoryAction(
  _prev: MemoryActionResult,
  formData: FormData
): Promise<MemoryActionResult> {
  const userId = await requireUserId();
  if (!userId) return { error: "You need to be signed in first." };

  const { createMemoryService } = await import("@/services/memory-service.factory");
  const service = await createMemoryService().catch(() => null);
  if (!service) return { error: "Solen is not connected to Supabase." };

  try {
    await service.remove(userId, { memoryId: String(formData.get("memoryId") ?? "") });
    revalidatePath("/memory");
    return {};
  } catch (error) {
    return { error: messageFor(error) };
  }
}

export async function setPinnedMemoryAction(
  _prev: MemoryActionResult,
  formData: FormData
): Promise<MemoryActionResult> {
  const userId = await requireUserId();
  if (!userId) return { error: "You need to be signed in first." };

  const { createMemoryService } = await import("@/services/memory-service.factory");
  const service = await createMemoryService().catch(() => null);
  if (!service) return { error: "Solen is not connected to Supabase." };

  try {
    const memory = await service.setPinned(
      userId,
      { memoryId: String(formData.get("memoryId") ?? "") },
      formData.get("pinned") === "true"
    );
    revalidatePath("/memory");
    return { memory };
  } catch (error) {
    return { error: messageFor(error) };
  }
}

export async function getProvenanceAction(memoryId: string): Promise<MemoryActionResult> {
  const userId = await requireUserId();
  if (!userId) return { error: "You need to be signed in first." };

  const { createMemoryService } = await import("@/services/memory-service.factory");
  const service = await createMemoryService().catch(() => null);
  if (!service) return { error: "Solen is not connected to Supabase." };

  try {
    const provenance = await service.provenance(userId, memoryId);
    return { provenance };
  } catch (error) {
    return { error: messageFor(error) };
  }
}
