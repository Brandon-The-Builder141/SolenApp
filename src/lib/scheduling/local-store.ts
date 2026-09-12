import { readFile } from "node:fs/promises";
import { withLocalFileLock, writeAtomicJson } from "@/lib/storage/local-file";
import { scheduleStoreSchema } from "./store-schema";
import path from "node:path";
import {
  dueScheduleItems,
  parseScheduleWhen,
  rollScheduleForward,
  type LocalScheduleItem,
  type Recurrence,
} from "@/lib/scheduling/local-calendar";

const STORE_DIR = ".solen";
const STORE_FILE = "schedules.json";

interface ScheduleStoreData {
  items: LocalScheduleItem[];
  pendingNotifications?: { item: LocalScheduleItem; firedAtMs: number }[];
}

export interface CreateScheduleInput {
  title: string;
  when: string;
  details?: string;
  recurrence?: Recurrence;
  timezone?: string;
}

function storePath() {
  return path.join(process.env.SOLEN_SCHEDULE_STORE_DIR || path.join(process.cwd(), STORE_DIR), STORE_FILE);
}

async function readStore(): Promise<ScheduleStoreData> {
  try {
    const raw = await readFile(/*turbopackIgnore: true*/ storePath(), "utf8");
    return scheduleStoreSchema.parse(JSON.parse(raw));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { items: [] };
    throw error;
  }
}

async function writeStore(data: ScheduleStoreData) {
  await writeAtomicJson(storePath(), scheduleStoreSchema.parse(data), () =>
    console.error("[Solen] Schedule temporary-file cleanup failed."));
}

export async function createLocalSchedule(input: CreateScheduleInput): Promise<LocalScheduleItem> {
  return withLocalFileLock(storePath(), () => createScheduleLocked(input));
}

async function createScheduleLocked(input: CreateScheduleInput): Promise<LocalScheduleItem> {
  const title = input.title.trim();
  if (!title) throw new Error("Schedule needs a title.");

  const nowMs = Date.now();
  const timezone = input.timezone?.trim() || "America/New_York";
  const recurrence = input.recurrence ?? "once";
  const nextFireAtMs = parseScheduleWhen(input.when, timezone, nowMs);
  if (recurrence === "once" && nextFireAtMs <= nowMs) throw new Error("That time is in the past.");

  const item: LocalScheduleItem = {
    id: crypto.randomUUID(),
    title: title.slice(0, 180),
    details: input.details?.trim().slice(0, 1000) || undefined,
    nextFireAtMs,
    recurrence,
    timezone,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
    active: true,
  };
  const data = await readStore();
  await writeStore({ ...data, items: [...data.items, item] });
  return item;
}

export async function listLocalSchedules(limit = Number.MAX_SAFE_INTEGER): Promise<LocalScheduleItem[]> {
  const data = await readStore();
  return data.items
    .filter((item) => item.active)
    .sort((a, b) => a.nextFireAtMs - b.nextFireAtMs)
    .slice(0, limit);
}

export async function cancelLocalSchedule(idOrTitle: string): Promise<LocalScheduleItem> {
  return withLocalFileLock(storePath(), () => cancelScheduleLocked(idOrTitle));
}

async function cancelScheduleLocked(idOrTitle: string): Promise<LocalScheduleItem> {
  const data = await readStore();
  const needle = idOrTitle.trim().toLowerCase();
  let cancelled: LocalScheduleItem | null = null;
  const items = data.items.map((item) => {
    if (cancelled || !item.active) return item;
    if (item.id === idOrTitle || item.title.toLowerCase().includes(needle)) {
      cancelled = { ...item, active: false, updatedAtMs: Date.now() };
      return cancelled;
    }
    return item;
  });

  if (!cancelled) throw new Error("No matching active schedule was found.");
  await writeStore({ ...data, items });
  return cancelled;
}

export async function fireDueLocalSchedules(nowMs = Date.now()) {
  return withLocalFileLock(storePath(), () => fireSchedulesLocked(nowMs));
}

async function fireSchedulesLocked(nowMs: number) {
  const data = await readStore();
  const due = dueScheduleItems(data.items, nowMs);
  if (due.length === 0) return { fired: [], items: data.items };

  const dueIds = new Set(due.map((item) => item.id));
  const items = data.items.map((item) => (dueIds.has(item.id) ? rollScheduleForward(item, nowMs) : item));
  // Advance schedules and retain their original occurrence in one atomic commit.
  await writeStore({ ...data, items, pendingNotifications: [
    ...(data.pendingNotifications ?? []),
    ...due.map((item) => ({ item, firedAtMs: nowMs })),
  ] });
  return { fired: due, items };
}

/** Delivery must deduplicate by schedule id + original due time. Ack only after persistence. */
export async function deliverPendingScheduleNotifications<T>(
  deliver: (items: LocalScheduleItem[], firedAtMs: number) => Promise<T[]>
): Promise<T[]> {
  return withLocalFileLock(storePath(), async () => {
    const data = await readStore();
    const pending = data.pendingNotifications ?? [];
    const delivered: T[] = [];
    for (const entry of pending) delivered.push(...await deliver([entry.item], entry.firedAtMs));
    if (pending.length) await writeStore({ ...data, pendingNotifications: [] });
    return delivered;
  });
}

export function formatScheduleForPrompt(item: LocalScheduleItem) {
  const when = new Intl.DateTimeFormat("en-US", {
    timeZone: item.timezone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(item.nextFireAtMs));
  const repeats = item.recurrence === "once" ? "" : `, repeats ${item.recurrence}`;
  return `${item.title} (${when}${repeats}, id ${item.id.slice(0, 8)})`;
}
