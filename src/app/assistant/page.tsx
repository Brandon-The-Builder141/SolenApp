import { redirect } from "next/navigation";
import { ChatView } from "@/components/chat/chat-view";
import { AppShell } from "@/components/layout/app-shell";
import { getSessionState } from "@/lib/auth/session";

export default async function AssistantPage() {
  const session = await getSessionState();

  if (session.configured && !session.user) redirect("/welcome");
  if (session.configured && session.user && !session.user.onboarded) {
    redirect("/onboarding");
  }

  return (
    <AppShell session={session}>
      <ChatView />
    </AppShell>
  );
}
