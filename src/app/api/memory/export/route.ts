import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { MemoryError } from "@/services/memory-service";

/**
 * Grants the signed-in user a downloadable JSON export of their memories.
 * Server-side only; never exposes another user's data.
 */
export async function GET() {
  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: "Solen is not connected to Supabase." }, { status: 503 });
  }

  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { createMemoryService } = await import("@/services/memory-service.factory");
    const service = await createMemoryService();
    const bundle = await service.exportBundle(user.id);

    return new Response(JSON.stringify(bundle, null, 2), {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="solen-memories-${user.id.slice(0, 8)}.json"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    const message = error instanceof MemoryError ? error.message : "Export failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
