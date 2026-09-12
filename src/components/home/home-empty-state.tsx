import type { LucideIcon } from "lucide-react";
import Link from "next/link";

/**
 * Honest empty state: shown only when there is genuinely nothing to show.
 * Never fabricates rows to make a section look alive. When `href` is set the
 * whole card becomes a link into the feature.
 */
export function HomeEmptyState({
  title,
  body,
  icon: Icon,
  href,
}: {
  title: string;
  body: string;
  icon: LucideIcon;
  href?: string;
}) {
  const inner = (
    <>
      <div className="flex items-center gap-2">
        <Icon className="size-4 text-muted-foreground" />
        <h2 className="text-sm font-semibold">{title}</h2>
      </div>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{body}</p>
    </>
  );

  return (
    <section className="rounded-2xl border border-dashed border-border bg-card/40 p-5 transition-colors hover:border-primary/40">
      {href ? (
        <Link
          href={href}
          className="block focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          {inner}
        </Link>
      ) : (
        inner
      )}
    </section>
  );
}
