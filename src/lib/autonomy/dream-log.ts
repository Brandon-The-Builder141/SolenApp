import { z } from "zod";
import { readLocalJson, withAutonomyLock, writeLocalJson } from "./local-store";

const DREAM_FILE = "autonomy-dreams.json";

const dreamSchema = z.object({
  id: z.string(),
  topic: z.string(),
  bucket: z.string(),
  content: z.string(),
  createdAtMs: z.number().finite(),
  surfacedInChatAtMs: z.number().finite().nullable(),
});
const dreamStoreSchema = z.object({ dreams: z.array(dreamSchema) });

export type DreamEntry = z.infer<typeof dreamSchema>;

async function readDreams(): Promise<DreamEntry[]> {
  const value = await readLocalJson(DREAM_FILE);
  return value === undefined ? [] : dreamStoreSchema.parse(value).dreams;
}

async function writeDreams(dreams: DreamEntry[]) {
  await writeLocalJson(DREAM_FILE, dreamStoreSchema.parse({ dreams }));
}

export async function appendDreamEntry(input: {
  topic: string;
  bucket: string;
  content: string;
  createdAtMs: number;
}): Promise<DreamEntry> {
  return withAutonomyLock("autonomy-dreams", async () => {
    const dreams = await readDreams();
    const entry: DreamEntry = {
      id: crypto.randomUUID(),
      topic: input.topic,
      bucket: input.bucket,
      content: input.content,
      createdAtMs: input.createdAtMs,
      surfacedInChatAtMs: null,
    };
    // Bounded so a long-quiet stretch can't grow this file without limit.
    await writeDreams([...dreams, entry].slice(-200));
    return entry;
  });
}

/** Full history for a browsable dream log. Never mutates read state. */
export async function listDreams(limit = 100): Promise<DreamEntry[]> {
  const dreams = await readDreams();
  return [...dreams].sort((a, b) => b.createdAtMs - a.createdAtMs).slice(0, limit);
}

/** Picks up to `limit` never-surfaced dreams and marks them surfaced, for weaving into the next real chat turn. */
export async function takeUnsurfacedDreamsForChat(
  limit = 2,
  nowMs = Date.now()
): Promise<DreamEntry[]> {
  return withAutonomyLock("autonomy-dreams", async () => {
    const dreams = await readDreams();
    const unsurfaced = dreams
      .filter((dream) => dream.surfacedInChatAtMs === null)
      .sort((a, b) => a.createdAtMs - b.createdAtMs)
      .slice(0, limit);
    if (unsurfaced.length === 0) return [];

    const takenIds = new Set(unsurfaced.map((dream) => dream.id));
    await writeDreams(
      dreams.map((dream) =>
        takenIds.has(dream.id) ? { ...dream, surfacedInChatAtMs: nowMs } : dream
      )
    );
    return unsurfaced.map((dream) => ({ ...dream, surfacedInChatAtMs: nowMs }));
  });
}
