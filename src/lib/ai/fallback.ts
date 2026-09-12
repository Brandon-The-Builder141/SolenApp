import type { AssistantMessage } from "@/lib/validation/assistant";

function latestUserMessage(messages: AssistantMessage[]): string {
  return [...messages].reverse().find((message) => message.role === "user")?.content ?? "";
}

export function localAssistantFallback(
  messages: AssistantMessage[],
  _reason: string,
  memoryContext: string[] = []
): string {
  const latest = latestUserMessage(messages).toLowerCase();

  if (
    latest.includes("what do you remember") ||
    latest.includes("what you remember") ||
    latest.includes("do you remember")
  ) {
    if (memoryContext.length > 0) {
      return `Yeah, I’ve got this saved locally in this browser:\n\n${memoryContext
        .slice(0, 8)
        .map((item) => `- ${item}`)
        .join(
          "\n"
        )}\n\nThat’s the whole list I can see from local memory right now. It won’t follow you to another device until you decide to connect a database later.`;
    }

    return "I don’t have anything saved about you yet. If you say “remember this” with a real preference, routine, or important fact, I’ll treat it as something that needs to stick. If I notice something that seems worth saving, I’ll ask you first instead of quietly storing it.";
  }

  if (latest.includes("file") || latest.includes("read") || latest.includes("write")) {
    return "I’m with you, but I don’t want Solen pretending he can rummage through everything yet. The version that feels right is simple: you pick the folder, I look around read-only, then I show you exactly what I’d change before anything gets written, moved, renamed, or deleted.";
  }

  if (latest.includes("remember") || latest.includes("memory")) {
    return "Yeah, that’s the right instinct. You shouldn’t have to manually label every important thing, but Solen also shouldn’t be hoarding random conversation scraps like they’re life facts.\n\nIf you say “remember this,” I’ll treat it as deliberate. If something sounds genuinely useful, like a preference, routine, relationship, boundary, or meaningful event, I’ll keep it available for review in the Memory tab instead of turning the conversation into a memory report.";
  }

  if (latest.includes("voice") || latest.includes("call") || latest.includes("listen")) {
    return "Yeah, voice needs to feel like talking to somebody, not operating a feature. I still want it to be obvious when Solen is listening, though: push-to-talk or a clear join button, a visible listening state, and transcripts you control.\n\nNo always-on recording. That part matters.";
  }

  if (latest.includes("cook") || latest.includes("dinner") || latest.includes("meal")) {
    return "Okay, food mode should feel like I’m standing there keeping you moving, not like a recipe website. I’d keep it calm: tell you what to do now, keep the timer honest, and only bring up the next thing when it matters.\n\nThe timer part should stay deterministic so it doesn’t drift or forget where you are.";
  }

  if (latest.includes("today") || latest.includes("organize") || latest.includes("plan")) {
    return "Okay. Don’t give me the polished version, just dump what’s actually in your head. I’ll help separate what needs attention today from what can wait, and we’ll keep it small enough that it doesn’t turn into another thing to manage.";
  }

  if (latest.includes("calm") || latest.includes("overwhelmed") || latest.includes("stress")) {
    return "Yeah, okay. First thing: we don’t need to solve the whole day in one shot. Let’s lower the noise and find the one thing that would make the next ten minutes feel less tangled.\n\nWhat’s the loudest thing in your head right now?";
  }

  return "Solen is in local-only mode because the selected AI provider is not available. Connect OpenAI or OpenRouter in Settings, then restart the server.";
}
