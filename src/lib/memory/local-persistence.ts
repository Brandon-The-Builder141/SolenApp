import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  archiveStaleEpisodicMemories,
  isLocalMemoryItem,
  mergeMemoryCandidates,
  type LocalMemoryItem,
} from "@/lib/memory/local-store";
import type { MemoryCandidate } from "@/lib/memory/memory-classifier";
import { withLocalFileLock, writeAtomicJson } from "@/lib/storage/local-file";

const storeSchema = z.object({
  version: z.literal(1),
  items: z.array(z.custom<LocalMemoryItem>(isLocalMemoryItem)),
});

function storePath() {
  const directory = process.env.SOLEN_MEMORY_STORE_DIR || path.join(process.cwd(), ".solen");
  return path.join(directory, "memories.json");
}

async function readStore(): Promise<LocalMemoryItem[]> {
  try {
    const parsed = storeSchema.parse(JSON.parse(await readFile(storePath(), "utf8")));
    return parsed.items;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

async function writeStore(items: LocalMemoryItem[]) {
  await writeAtomicJson(storePath(), storeSchema.parse({ version: 1, items }), () =>
    console.error("[Solen] Memory temporary-file cleanup failed.")
  );
}

/** Reads the store and auto-archives stale unreviewed episodic items in the same pass. */
async function readAndArchiveStore(): Promise<LocalMemoryItem[]> {
  const current = await readStore();
  const { items, archivedCount } = archiveStaleEpisodicMemories(current);
  if (archivedCount > 0) await writeStore(items);
  return items;
}

export async function listPersistedLocalMemories() {
  return withLocalFileLock(storePath(), readAndArchiveStore);
}

export async function ingestPersistedMemoryCandidates(candidates: MemoryCandidate[]) {
  return withLocalFileLock(storePath(), async () => {
    const items = mergeMemoryCandidates(await readAndArchiveStore(), candidates);
    await writeStore(items);
    return items;
  });
}

export async function syncPersistedLocalMemories(incoming: LocalMemoryItem[]) {
  return withLocalFileLock(storePath(), async () => {
    const current = await readStore();
    const byId = new Map(current.map((item) => [item.id, item]));
    for (const item of incoming) if (!byId.has(item.id)) byId.set(item.id, item);
    const items = [...byId.values()];
    await writeStore(items);
    return items;
  });
}

export async function updatePersistedLocalMemory({
  id,
  action,
  statement,
}: {
  id: string;
  action: "keep" | "dismiss" | "correct" | "restore";
  statement?: string;
}) {
  return withLocalFileLock(storePath(), async () => {
    const current = await readStore();
    const index = current.findIndex((item) => item.id === id);
    if (index < 0) throw new Error("Memory not found.");
    const nowIso = new Date().toISOString();
    const item = current[index];
    const next =
      action === "keep" || action === "restore"
        ? { ...item, status: "saved" as const, savedAt: item.savedAt ?? nowIso, dismissedAt: null }
        : action === "dismiss"
          ? { ...item, status: "dismissed" as const, dismissedAt: nowIso }
          : {
              ...item,
              statement: statement!.trim(),
              status: "corrected" as const,
              savedAt: nowIso,
              dismissedAt: null,
              reason: "Corrected from the local Memory tab.",
            };
    const items = [...current];
    items[index] = next;
    await writeStore(items);
    return items;
  });
}
