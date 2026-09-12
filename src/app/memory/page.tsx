import { redirect } from "next/navigation";
import { LocalMemoryLibrary } from "@/components/memory/local-memory-library";
import { AppShell } from "@/components/layout/app-shell";
import { getSessionState } from "@/lib/auth/session";

export default async function MemoryPage() {
  const session = await getSessionState();

  if (session.configured && !session.user) redirect("/welcome");
  if (session.configured && session.user && !session.user.onboarded) redirect("/onboarding");

  return (
    <AppShell session={session}>
      <section className="space-y-6">
        <header className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">Memory</h1>
          <p className="max-w-prose text-muted-foreground">
            Review what Solen keeps locally, including pending, saved, corrected, and dismissed
            memories.
          </p>
        </header>
        <LocalMemoryLibrary />
      </section>
    </AppShell>
  );
}
