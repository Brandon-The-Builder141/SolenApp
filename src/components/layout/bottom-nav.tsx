import Link from "next/link";
import { NAV_ITEMS } from "@/components/layout/nav-items";

export function BottomNav() {
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background/95 backdrop-blur md:hidden"
    >
      <div className="mx-auto flex h-16 max-w-3xl items-stretch px-2">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;

          if (!item.available) {
            return (
              <div
                key={item.label}
                title={`${item.label} — coming next`}
                aria-label={`${item.label} (coming next)`}
                className="flex flex-1 cursor-not-allowed flex-col items-center justify-center gap-1 text-muted-foreground/50"
              >
                <Icon className="size-5" />
                <span className="text-[11px]">{item.label}</span>
              </div>
            );
          }

          return (
            <Link
              key={item.label}
              href={item.href}
              className="flex flex-1 flex-col items-center justify-center gap-1 text-foreground"
            >
              <Icon className="size-5" />
              <span className="text-[11px]">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}