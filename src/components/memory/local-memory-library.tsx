"use client";

import { Brain, Check, Download, Pencil, RotateCcw, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  LOCAL_MEMORY_STORAGE_KEY,
  LOCAL_MEMORY_TIER_LABELS,
  parseLocalMemoryItems,
  type LocalMemoryItem,
} from "@/lib/memory/local-store";

function loadLocalMemories(): LocalMemoryItem[] {
  try {
    return parseLocalMemoryItems(window.localStorage.getItem(LOCAL_MEMORY_STORAGE_KEY));
  } catch {
    return [];
  }
}

function saveLocalMemories(items: LocalMemoryItem[]) {
  window.localStorage.setItem(LOCAL_MEMORY_STORAGE_KEY, JSON.stringify(items));
}

function statusLabel(item: LocalMemoryItem) {
  if (item.status === "pending") return "Review";
  if (item.status === "dismissed") return "Dismissed";
  if (item.status === "corrected") return "Corrected";
  if (item.source === "explicit_remember") return "Remembered";
  if (item.tier === "short_term") return "Holding";
  return "Kept";
}

export function LocalMemoryLibrary() {
  const [items, setItems] = useState<LocalMemoryItem[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    queueMicrotask(() => {
      const cached = loadLocalMemories();
      setItems(cached);
      void fetch("/api/memory/local", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ operation: "sync", items: cached }),
      })
        .then(async (response) => {
          const data = (await response.json().catch(() => ({}))) as {
            items?: unknown;
            error?: string;
          };
          if (!response.ok) throw new Error(data.error ?? "Local memory could not be loaded.");
          const persisted = parseLocalMemoryItems(JSON.stringify(data.items ?? []));
          setItems(persisted);
          saveLocalMemories(persisted);
        })
        .catch((reason) =>
          setError(reason instanceof Error ? reason.message : "Local memory could not be loaded.")
        )
        .finally(() => setLoaded(true));
    });
  }, []);

  const visible = useMemo(
    () =>
      [...items].sort((a, b) =>
        (b.lastSeenAt ?? b.savedAt ?? b.createdAt).localeCompare(
          a.lastSeenAt ?? a.savedAt ?? a.createdAt
        )
      ),
    [items]
  );

  function updateItems(next: LocalMemoryItem[]) {
    setItems(next);
    saveLocalMemories(next);
  }

  async function runOperation(body: Record<string, string>) {
    setError(null);
    try {
      const response = await fetch("/api/memory/local", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json().catch(() => ({}))) as {
        items?: unknown;
        error?: string;
      };
      if (!response.ok) throw new Error(data.error ?? "Local memory could not be updated.");
      updateItems(parseLocalMemoryItems(JSON.stringify(data.items ?? [])));
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Local memory could not be updated.");
      return false;
    }
  }

  function startCorrecting(item: LocalMemoryItem) {
    setEditingId(item.id);
    setDraft(item.statement);
  }

  function cancelCorrecting() {
    setEditingId(null);
    setDraft("");
  }

  async function saveCorrection(id: string) {
    const statement = draft.trim();
    if (!statement) return;

    if (await runOperation({ operation: "correct", id, statement })) cancelCorrecting();
  }

  function exportMemory() {
    const blob = new Blob([JSON.stringify(visible, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `solen-local-memory-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Brain className="size-4" />
          <span>{loaded ? `${visible.length} local memories` : "Loading local memory"}</span>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={exportMemory}>
            <Download className="size-3.5" />
            Export
          </Button>
        </div>
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {visible.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No local memories yet. Tell Solen “remember this” in chat, or keep one of his memory
          suggestions.
        </p>
      ) : (
        <div className="grid gap-3">
          {visible.map((item) => (
            <article
              key={item.id}
              className="rounded-lg border border-border bg-card/60 p-4 text-sm shadow-sm"
            >
              <div className="mb-2 flex flex-wrap items-center gap-1.5">
                <Badge variant={item.status === "pending" ? "secondary" : "outline"}>
                  {statusLabel(item)}
                </Badge>
                <Badge variant="outline">{LOCAL_MEMORY_TIER_LABELS[item.tier]}</Badge>
                <Badge variant="outline">{item.category}</Badge>
                <span className="text-xs text-muted-foreground">{item.confidence}%</span>
              </div>

              {editingId === item.id ? (
                <textarea
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  className="min-h-24 w-full rounded-lg border border-border bg-background/70 p-3 text-sm leading-6 outline-none focus:border-primary"
                  maxLength={500}
                />
              ) : (
                <p className="leading-6">{item.statement}</p>
              )}
              <p className="mt-1 text-xs text-muted-foreground">{item.reason}</p>

              <div className="mt-3 flex justify-end gap-2">
                {editingId === item.id ? (
                  <>
                    <Button type="button" size="sm" onClick={() => void saveCorrection(item.id)}>
                      <Check className="size-3.5" />
                      Save
                    </Button>
                    <Button type="button" size="sm" variant="ghost" onClick={cancelCorrecting}>
                      <X className="size-3.5" />
                      Cancel
                    </Button>
                  </>
                ) : item.status === "pending" ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void runOperation({ operation: "keep", id: item.id })}
                  >
                    Keep
                  </Button>
                ) : item.status === "dismissed" ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void runOperation({ operation: "restore", id: item.id })}
                  >
                    <RotateCcw className="size-3.5" />
                    Restore
                  </Button>
                ) : null}
                {editingId !== item.id ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => startCorrecting(item)}
                    >
                      <Pencil className="size-3.5" />
                      Correct
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => void runOperation({ operation: "dismiss", id: item.id })}
                      disabled={item.status === "dismissed"}
                    >
                      <Trash2 className="size-3.5" />
                      Forget
                    </Button>
                  </>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
