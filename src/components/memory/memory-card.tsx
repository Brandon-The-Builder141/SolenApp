import type { SemanticMemory } from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { MemoryActions } from "@/components/memory/memory-actions";
import { ProvenanceDialog } from "@/components/memory/provenance-dialog";
import { categoryLabel, sourceLabel } from "@/components/memory/labels";

export function MemoryCard({ memory }: { memory: SemanticMemory }) {
  return (
    <Card className="border-border bg-card">
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="outline">{categoryLabel(memory.category)}</Badge>
              {memory.pinnedAt ? <Badge>pinned</Badge> : null}
              {memory.status === "active" ? null : (
                <Badge variant="secondary">{memory.status}</Badge>
              )}
            </div>
            <p className="mt-2 text-sm leading-6">{memory.statement}</p>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {sourceLabel(memory.source)} · confidence {memory.confidence}%
            </p>
          </div>
          <MemoryActions memory={memory} />
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-3 text-xs text-muted-foreground">
          <span>
            First noted <time>{new Date(memory.firstObservedAt).toLocaleDateString()}</time>
          </span>
          {memory.lastConfirmedAt ? (
            <span>
              Confirmed <time>{new Date(memory.lastConfirmedAt).toLocaleDateString()}</time>
            </span>
          ) : null}
          <span>{memory.evidenceCount} evidence</span>
          <ProvenanceDialog memory={memory} />
        </div>
      </CardContent>
    </Card>
  );
}
