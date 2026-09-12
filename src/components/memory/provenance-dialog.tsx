"use client";

import { useState, useTransition } from "react";
import { Sparkles } from "lucide-react";
import { getProvenanceAction, type MemoryActionResult } from "@/features/memory/actions";
import type { MemoryProvenance } from "@/services/memory-service";
import type { SemanticMemory } from "@/types/domain";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";

/**
 * "Why do you think that?" — the memory's observability surface. Shows the
 * exact evidence and correction history behind a claim, nothing more.
 */
export function ProvenanceDialog({ memory }: { memory: SemanticMemory }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<MemoryProvenance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function load(result: MemoryActionResult) {
    setError(result.error ? result.error : null);
    if (result.provenance) setData(result.provenance);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next && !data) {
          startTransition(async () => {
            const result = await getProvenanceAction(memory.id);
            load(result);
          });
        }
      }}
    >
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="text-muted-foreground">
          <Sparkles className="size-3.5" />
          Why does Solen think that?
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[80dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Why Solen says this</DialogTitle>
          <DialogDescription>
            Every claim traces to real evidence you or Solen recorded — never invented in this
            dialog.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{memory.category}</Badge>
            {memory.status === "active" ? null : <Badge>{memory.status}</Badge>}
            <span className="text-xs text-muted-foreground">confidence {memory.confidence}%</span>
          </div>
          <p className="mt-2">{memory.statement}</p>
        </div>

        {pending && !data ? <p className="text-sm text-muted-foreground">Looking it up…</p> : null}

        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}

        {data ? (
          <>
            <section className="space-y-2">
              <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Evidence ({data.evidence.length})
              </h3>
              {data.evidence.length === 0 ? (
                <p className="text-sm text-muted-foreground">No recorded evidence yet.</p>
              ) : (
                <ul className="space-y-1.5">
                  {data.evidence.map((evidence) => (
                    <li key={evidence.id} className="text-sm">
                      <span className="text-muted-foreground">{evidence.kind}</span>
                      <span className="text-muted-foreground"> · </span>
                      <time>{new Date(evidence.confirmedAt).toLocaleDateString()}</time>
                      {evidence.detail ? (
                        <span className="block text-xs text-muted-foreground">
                          {JSON.stringify(evidence.detail)}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <Separator />

            <section className="space-y-2">
              <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                Correction history ({data.corrections.length})
              </h3>
              {data.corrections.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  This memory hasn&apos;t been corrected.
                </p>
              ) : (
                <ul className="space-y-2">
                  {data.corrections.map((correction) => (
                    <li key={correction.id} className="rounded-lg border border-border p-3 text-sm">
                      <time className="text-xs text-muted-foreground">
                        {new Date(correction.createdAt).toLocaleDateString()}
                      </time>
                      <p className="mt-1 text-muted-foreground line-through">
                        {correction.oldStatement}
                      </p>
                      {correction.newStatement ? (
                        <p className="mt-1">{correction.newStatement}</p>
                      ) : (
                        <p className="mt-1">Rejected (corrected away).</p>
                      )}
                      {correction.reason ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Why: {correction.reason}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
