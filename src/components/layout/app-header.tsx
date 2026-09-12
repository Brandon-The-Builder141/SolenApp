import Link from "next/link";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { UserMenu } from "@/components/layout/user-menu";
import type { SessionState } from "@/lib/auth/session";

export function AppHeader({ session }: { session: SessionState }) {
  return (
    <header className="sticky top-0 z-20 border-b border-border bg-background/82 backdrop-blur-xl md:hidden">
      <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between px-4 sm:px-6">
        <Link href="/assistant" className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="relative flex size-8 items-center justify-center rounded-lg border border-primary/20 bg-primary/10">
            <span className="absolute size-5 rounded-full bg-primary/20 blur-md" />
            <span className="relative size-2.5 rounded-full bg-primary" />
          </span>
          Solen
        </Link>

        <div className="flex items-center gap-1">
          <UserMenu user={session.user} configured={session.configured} />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
