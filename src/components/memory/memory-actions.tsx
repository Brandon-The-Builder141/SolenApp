"use client";

import { useTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { MoreHorizontal, Pin, PinOff } from "lucide-react";
import {
  deleteMemoryAction,
  rejectMemoryAction,
  setPinnedMemoryAction,
  type MemoryActionResult,
} from "@/features/memory/actions";
import type { SemanticMemory } from "@/types/domain";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { CorrectMemoryDialog } from "@/components/memory/correct-memory-dialog";

/**
 * Per-memory actions. Destructive operations (reject / delete) use a
 * calm two-step confirm instead of an interruptive modal.
 */
export function MemoryActions({ memory }: { memory: SemanticMemory }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | "reject" | "delete">(null);

  function run(
    action: (prev: MemoryActionResult, formData: FormData) => Promise<MemoryActionResult>,
    build: () => FormData
  ) {
    setError(null);
    startTransition(async () => {
      const result = await action({}, build());
      if (result.error) {
        setError(result.error);
      } else {
        setConfirm(null);
        router.refresh();
      }
    });
  }

  function formFor(id: string, extra?: Record<string, string>) {
    const fd = new FormData();
    fd.set("memoryId", id);
    if (extra) {
      for (const [key, value] of Object.entries(extra)) fd.set(key, value);
    }
    return fd;
  }

  return (
    <div className="flex items-center gap-1">
      <CorrectMemoryDialog memory={memory} />
      <Button
        variant="ghost"
        size="icon"
        aria-label={memory.pinnedAt ? "Unpin memory" : "Pin memory"}
        disabled={pending}
        onClick={() =>
          run(setPinnedMemoryAction, () => formFor(memory.id, { pinned: String(!memory.pinnedAt) }))
        }
      >
        {memory.pinnedAt ? <PinOff className="size-4" /> : <Pin className="size-4" />}
      </Button>

      {confirm === null ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="More memory actions">
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setConfirm("reject")}>
              That&apos;s wrong — forget it
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => setConfirm("delete")}>
              Delete permanently
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <div className="flex items-center gap-1.5 rounded-full border border-border px-2 py-1">
          <span className="text-xs text-muted-foreground">
            {confirm === "reject" ? "Forget this?" : "Delete this?"}
          </span>
          <Button
            size="sm"
            variant={confirm === "delete" ? "destructive" : "outline"}
            disabled={pending}
            onClick={() =>
              run(confirm === "reject" ? rejectMemoryAction : deleteMemoryAction, () =>
                formFor(memory.id)
              )
            }
          >
            Yes
          </Button>
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => setConfirm(null)}>
            No
          </Button>
        </div>
      )}

      {pending && (
        <span className="sr-only" role="status">
          Saving…
        </span>
      )}
      {error ? <span className="text-xs text-destructive">{error}</span> : null}
    </div>
  );
}
