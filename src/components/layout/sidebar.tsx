"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_ITEMS, SETTINGS_ITEM } from "@/components/layout/nav-items";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { UserMenu } from "@/components/layout/user-menu";
import type { SessionState } from "@/lib/auth/session";
import { cn } from "@/lib/utils";

export function Sidebar({ session }: { session: SessionState }) {
  const pathname = usePathname();

  return (
    <aside className="hidden h-dvh w-60 shrink-0 flex-col bg-white/[0.055] shadow-[inset_-1px_0_0_oklch(1_0_0_/_11%),0_28px_90px_oklch(0_0_0_/_24%)] ring-1 ring-white/12 backdrop-blur-2xl md:sticky md:top-0 md:flex">
      <div className="flex h-16 items-center px-5">
        <Link href="/assistant" className="flex min-w-0 items-center gap-3 font-semibold tracking-tight">
          <span className="relative flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.08] shadow-[inset_0_1px_0_oklch(1_0_0_/_18%),0_14px_36px_color-mix(in_oklch,var(--primary)_16%,transparent)] ring-1 ring-white/16 backdrop-blur-xl">
            <span className="absolute size-5 rounded-full bg-primary/20 blur-md" />
            <span className="relative size-3 rounded-full bg-primary shadow-[0_0_22px_oklch(0.76_0.15_172_/_65%)]" />
          </span>
          <span className="truncate text-base">Solen</span>
        </Link>
      </div>
      <nav className="flex-1 overflow-y-auto px-4 py-4">
        <ul className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

            return (
              <li key={item.label}>
                <Link
                  href={item.href}
                  className={cn(
                    "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors backdrop-blur-xl",
                    isActive
                      ? "bg-white/[0.105] font-medium text-sidebar-accent-foreground shadow-[inset_0_1px_0_oklch(1_0_0_/_20%),inset_0_-18px_24px_oklch(0_0_0_/_10%),0_14px_34px_color-mix(in_oklch,var(--primary)_16%,transparent)] ring-1 ring-primary/30"
                      : "text-sidebar-foreground/72 ring-1 ring-transparent hover:bg-white/[0.07] hover:text-sidebar-foreground hover:ring-white/12"
                  )}
                >
                  <Icon
                    className={cn(
                      "size-4 shrink-0 transition-colors",
                      isActive ? "text-primary" : "text-muted-foreground group-hover:text-primary"
                    )}
                  />
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="px-4 py-3">
        <Link
          href={SETTINGS_ITEM.href}
          className={cn(
            "flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors backdrop-blur-xl",
            pathname === SETTINGS_ITEM.href
              ? "bg-white/[0.105] font-medium text-sidebar-accent-foreground shadow-[inset_0_1px_0_oklch(1_0_0_/_20%)] ring-1 ring-primary/30"
              : "text-sidebar-foreground/72 ring-1 ring-transparent hover:bg-white/[0.07] hover:text-sidebar-foreground hover:ring-white/12"
          )}
        >
          <SETTINGS_ITEM.icon className="size-4 shrink-0 text-primary" />
          {SETTINGS_ITEM.label}
        </Link>
        <div className="flex items-center justify-between gap-2 px-1 pt-2">
          <UserMenu user={session.user} configured={session.configured} />
          <ThemeToggle />
        </div>
      </div>
    </aside>
  );
}
