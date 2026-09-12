import { NextResponse } from "next/server";
import { loadCurrentConversation } from "@/lib/conversation/persistence";
import { getSessionState } from "@/lib/auth/session";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export async function GET() {
  const session = await getSessionState();
  if (!session.configured) {
    return NextResponse.json({
      persisted: false,
      reason: "Supabase is not configured.",
      conversationId: null,
      messages: [],
    });
  }
  if (!session.user) {
    return NextResponse.json(
      { error: "Sign in before loading conversation history." },
      { status: 401 }
    );
  }

  const supabase = await createServerSupabaseClient();
  if (!supabase) {
    return NextResponse.json({
      persisted: false,
      reason: "Solen is not connected to Supabase.",
      conversationId: null,
      messages: [],
    });
  }

  try {
    const snapshot = await loadCurrentConversation({ client: supabase, userId: session.user.id });
    return NextResponse.json({ persisted: true, ...snapshot });
  } catch {
    return NextResponse.json(
      { error: "Solen could not load conversation history right now." },
      { status: 500 }
    );
  }
}
