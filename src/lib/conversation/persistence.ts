import type { SupabaseClient } from "@supabase/supabase-js";
import type { AssistantMessage } from "@/lib/validation/assistant";

type Client = SupabaseClient;

export interface PersistedConversationSnapshot {
  conversationId: string | null;
  messages: AssistantMessage[];
}

function titleFromMessage(content: string): string {
  const title = content.replace(/\s+/g, " ").trim().slice(0, 80);
  return title || "Solen conversation";
}

async function existingConversationId(
  client: Client,
  userId: string,
  conversationId?: string | null
) {
  if (!conversationId) return null;

  const { data, error } = await client
    .from("conversations")
    .select("id")
    .eq("user_id", userId)
    .eq("id", conversationId)
    .maybeSingle();

  if (error) throw error;
  return typeof data?.id === "string" ? data.id : null;
}

export async function ensureConversation({
  client,
  userId,
  conversationId,
  firstMessage,
}: {
  client: Client;
  userId: string;
  conversationId?: string | null;
  firstMessage: string;
}): Promise<string> {
  const existing = await existingConversationId(client, userId, conversationId);
  if (existing) return existing;

  const now = new Date().toISOString();
  const { data, error } = await client
    .from("conversations")
    .insert({
      user_id: userId,
      type: "private",
      title: titleFromMessage(firstMessage),
      last_message_at: now,
    })
    .select("id")
    .single();

  if (error) throw error;
  if (typeof data?.id !== "string") throw new Error("Conversation was not created.");
  return data.id;
}

export async function persistAssistantExchange({
  client,
  userId,
  conversationId,
  userMessage,
  assistantMessage,
}: {
  client: Client;
  userId: string;
  conversationId?: string | null;
  userMessage: string;
  assistantMessage: string;
}): Promise<string> {
  const now = new Date().toISOString();
  const id = await ensureConversation({
    client,
    userId,
    conversationId,
    firstMessage: userMessage,
  });

  const { error: messageError } = await client.from("messages").insert([
    {
      conversation_id: id,
      user_id: userId,
      role: "user",
      content: userMessage,
      status: "complete",
      data: { source: "chat" },
    },
    {
      conversation_id: id,
      user_id: userId,
      role: "assistant",
      content: assistantMessage,
      status: "complete",
      data: { source: "chat" },
    },
  ]);

  if (messageError) throw messageError;

  const { error: conversationError } = await client
    .from("conversations")
    .update({ last_message_at: now })
    .eq("user_id", userId)
    .eq("id", id);

  if (conversationError) throw conversationError;

  await setActiveConversation({ client, userId, conversationId: id });
  return id;
}

export async function setActiveConversation({
  client,
  userId,
  conversationId,
}: {
  client: Client;
  userId: string;
  conversationId: string;
}): Promise<void> {
  const { error } = await client.from("working_contexts").upsert(
    {
      user_id: userId,
      active_conversation_id: conversationId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );

  if (error) throw error;
}

async function activeConversationId(client: Client, userId: string): Promise<string | null> {
  const { data: workingContext, error: contextError } = await client
    .from("working_contexts")
    .select("active_conversation_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (contextError) throw contextError;
  if (typeof workingContext?.active_conversation_id === "string") {
    return workingContext.active_conversation_id;
  }

  const { data: latest, error: latestError } = await client
    .from("conversations")
    .select("id")
    .eq("user_id", userId)
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (latestError) throw latestError;
  return typeof latest?.id === "string" ? latest.id : null;
}

export async function loadCurrentConversation({
  client,
  userId,
}: {
  client: Client;
  userId: string;
}): Promise<PersistedConversationSnapshot> {
  const conversationId = await activeConversationId(client, userId);
  if (!conversationId) return { conversationId: null, messages: [] };

  const { data, error } = await client
    .from("messages")
    .select("role, content")
    .eq("user_id", userId)
    .eq("conversation_id", conversationId)
    .in("role", ["user", "assistant"])
    .order("created_at", { ascending: true })
    .limit(60);

  if (error) throw error;

  const messages = ((data ?? []) as Array<{ role?: string; content?: string }>)
    .filter(
      (message): message is AssistantMessage =>
        (message.role === "user" || message.role === "assistant") &&
        typeof message.content === "string" &&
        message.content.trim().length > 0
    )
    .map((message) => ({ role: message.role, content: message.content }));

  return { conversationId, messages };
}
