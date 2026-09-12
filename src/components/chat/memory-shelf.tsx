"use client";

import { Brain, Check, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LOCAL_MEMORY_TIER_LABELS, type LocalMemoryItem } from "@/lib/memory/local-store";

function statusLabel(item: LocalMemoryItem) {
  if (item.status === "pending") return "Review";
  if (item.source === "explicit_remember") return "Remembered";
  if (item.tier === "short_term") return "Holding";
  return "Kept";
}

export function MemoryShelf({
  items,
  onSave,
  onDismiss,
}: {
  items: LocalMemoryItem[];
  onSave: (id: string) => void;
  onDismiss: (id: string) => void;
}) {
  const visible = items
    .filter((item) => item.status !== "dismissed")
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === "pending" ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    })
    .slice(0, 4);

  if (visible.length === 0) return null;

  return (
    <section className="w-full max-w-lg space-y-2" aria-label="Memory review">
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <Brain className="size-3.5" />
        <span>Memory</span>
      </div>

      <div className="space-y-2">
        {visible.map((item) => (
          <article
            key={item.id}
            className="rounded-lg border border-border bg-background/70 p-3 text-sm shadow-sm"
          >
            <div className="mb-2 flex flex-wrap items-center gap-1.5">
              <Badge variant={item.status === "pending" ? "secondary" : "outline"}>
                {statusLabel(item)}
              </Badge>
              <Badge variant="outline">{LOCAL_MEMORY_TIER_LABELS[item.tier]}</Badge>
              {item.status === "saved" ? (
                <Badge variant={item.persisted ? "default" : "outline"}>
                  {item.persisted ? "Synced" : "Local"}
                </Badge>
              ) : null}
              <span className="text-xs text-muted-foreground">{item.confidence}%</span>
            </div>

            <p className="leading-5">{item.statement}</p>
            <p className="mt-1 text-xs text-muted-foreground">{item.persistError ?? item.reason}</p>

            <div className="mt-3 flex justify-end gap-2">
              {item.status === "pending" ? (
                <Button type="button" size="sm" onClick={() => onSave(item.id)}>
                  <Check className="size-3.5" />
                  Keep
                </Button>
              ) : null}
              <Button type="button" size="sm" variant="ghost" onClick={() => onDismiss(item.id)}>
                <X className="size-3.5" />
                {item.status === "pending" ? "Skip" : "Forget"}
              </Button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
