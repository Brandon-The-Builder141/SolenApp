import { redirect } from "next/navigation";
import { DreamLog } from "@/components/memory/dream-log";
import { AppShell } from "@/components/layout/app-shell";
import { getSessionState } from "@/lib/auth/session";

export default async function DreamsPage() {
  const session = await getSessionState();

  if (session.configured && !session.user) redirect("/welcome");
  if (session.configured && session.user && !session.user.onboarded) redirect("/onboarding");

  return (
    <AppShell session={session}>
      <section className="space-y-6">
        <header className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">Dreams</h1>
          <p className="max-w-prose text-muted-foreground">
            Private thoughts Solen had while you were away long enough that reaching out directly
            didn&apos;t make sense. He may bring one up naturally next time you talk.
          </p>
        </header>
        <DreamLog />
      </section>
    </AppShell>
  );
}
