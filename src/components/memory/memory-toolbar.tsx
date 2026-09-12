"use client";

import { useRouter } from "next/navigation";
import { Download, Search } from "lucide-react";
import { AddMemoryDialog } from "@/components/memory/add-memory-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Search box, add dialog, and JSON export for the memory page. */
export function MemoryToolbar({ query }: { query?: string }) {
  const router = useRouter();

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <form
        role="search"
        className="relative flex-1"
        onSubmit={(event) => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get("q")?.toString().trim() ?? "";
          router.push(value ? `/memory?q=${encodeURIComponent(value)}` : "/memory");
        }}
      >
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          name="q"
          defaultValue={query ?? ""}
          placeholder="Search memories…"
          aria-label="Search memories"
          className="pl-9"
        />
      </form>

      <div className="flex items-center gap-2">
        <AddMemoryDialog />
        <Button asChild variant="outline">
          <a href="/api/memory/export" download>
            <Download />
            Export
          </a>
        </Button>
      </div>
    </div>
  );
}
