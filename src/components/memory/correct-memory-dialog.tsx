"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { correctMemoryAction } from "@/features/memory/actions";
import type { SemanticMemory } from "@/types/domain";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

/**
 * Correct an existing memory. The old statement is deprecated — never
 * overwritten — and the corrected statement becomes the new current truth.
 */
export function CorrectMemoryDialog({ memory }: { memory: SemanticMemory }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Correct this memory" title="Correct">
          <Pencil className="size-4" />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Correct this memory</DialogTitle>
          <DialogDescription>
            The old version is kept as history. The correction becomes the current truth.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            const fd = new FormData(event.currentTarget);
            setError(null);
            startTransition(async () => {
              const result = await correctMemoryAction({}, fd);
              if (result.error) {
                setError(result.error);
                return;
              }
              setOpen(false);
              router.refresh();
            });
          }}
        >
          <div className="space-y-2">
            <Label>Current version</Label>
            <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
              {memory.statement}
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="newStatement">Corrected statement</Label>
            <Textarea
              id="newStatement"
              name="newStatement"
              defaultValue={memory.statement}
              required
              maxLength={1000}
              rows={3}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="reason">Why (optional)</Label>
            <Textarea
              id="reason"
              name="reason"
              placeholder="e.g. That preference changed last month"
              maxLength={1000}
              rows={2}
            />
            <input type="hidden" name="memoryId" value={memory.id} />
          </div>
          {error ? (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Save correction"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
