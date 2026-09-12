import { Brain } from "lucide-react";
import { AddMemoryDialog } from "@/components/memory/add-memory-dialog";

/**
 * Honest empty state for the memory page. Shows only when there is genuinely
 * nothing to show; never fabricates memories to make the page look alive.
 */
export function MemoryEmptyState({ query }: { query?: string }) {
  return (
    <section className="rounded-2xl border border-dashed border-border bg-card/40 p-6">
      <div className="flex items-center gap-2">
        <Brain className="size-4 text-muted-foreground" />
        <h2 className="text-sm font-semibold">
          {query ? "Nothing matches that search" : "No memories yet"}
        </h2>
      </div>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        {query ? (
          <>Nothing matched &ldquo;{query}&rdquo;. Try fewer or different words.</>
        ) : (
          <>
            Solen keeps only what you choose to record — never what it guesses. Add your first
            memory to see it here.
          </>
        )}
      </p>
      {query ? null : (
        <div className="mt-4">
          <AddMemoryDialog />
        </div>
      )}
    </section>
  );
}
