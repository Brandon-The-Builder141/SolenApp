import { AppHeader } from "@/components/layout/app-header";
import { BottomNav } from "@/components/layout/bottom-nav";
import { Sidebar } from "@/components/layout/sidebar";
import type { SessionState } from "@/lib/auth/session";

export function AppShell({
  session,
  children,
}: {
  session: SessionState;
  children: React.ReactNode;
}) {
  return (
    <div className="relative flex min-h-dvh flex-row overflow-hidden">
      <Sidebar session={session} />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppHeader session={session} />
        <main className="relative w-full flex-1 px-4 pb-28 pt-5 sm:px-6 md:pb-8 md:pt-6 lg:px-8">
          {children}
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
