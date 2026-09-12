import { NextRequest, NextResponse } from "next/server";
import { commitApprovedMemoryCandidate } from "@/lib/memory/persistence";
import { getSessionState } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { commitMemoryCandidateSchema } from "@/lib/validation/memory";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const parsed = commitMemoryCandidateSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid memory candidate." }, { status: 400 });
  }

  const session = await getSessionState();
  if (!session.configured) {
    return NextResponse.json({
      persisted: false,
      reason: "Supabase is not configured.",
    });
  }
  if (!session.user) {
    return NextResponse.json({ error: "Sign in before saving memory." }, { status: 401 });
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({
      persisted: false,
      reason: "Solen is not connected to Supabase.",
    });
  }

  try {
    const result = await commitApprovedMemoryCandidate({
      client: supabase,
      userId: session.user.id,
      candidate: parsed.data.candidate,
      conversationId: parsed.data.conversationId,
    });

    return NextResponse.json({ persisted: true, ...result });
  } catch {
    return NextResponse.json(
      { error: "Solen could not save that memory right now." },
      { status: 500 }
    );
  }
}
