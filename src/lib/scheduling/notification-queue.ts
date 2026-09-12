import { readFile } from "node:fs/promises";
import { withLocalFileLock, writeAtomicJson } from "@/lib/storage/local-file";
import { notificationStoreSchema } from "./store-schema";
import path from "node:path";
import type { LocalScheduleItem } from "@/lib/scheduling/local-calendar";
import { formatScheduleForPrompt } from "@/lib/scheduling/local-store";

const STORE_DIR = ".solen";
const QUEUE_FILE = "schedule-notifications.json";

export interface ScheduleNotification {
  id: string;
  scheduleId: string;
  title: string;
  summary: string;
  recurrence: LocalScheduleItem["recurrence"];
  firedAtMs: number;
  readAtMs: number | null;
}

interface NotificationQueueData {
  notifications: ScheduleNotification[];
}

function queuePath() {
  return path.join(
    process.env.SOLEN_SCHEDULE_STORE_DIR || path.join(process.cwd(), STORE_DIR),
    QUEUE_FILE
  );
}

async function readQueue(): Promise<NotificationQueueData> {
  try {
    const raw = await readFile(/*turbopackIgnore: true*/ queuePath(), "utf8");
    return notificationStoreSchema.parse(JSON.parse(raw));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { notifications: [] };
    throw error;
  }
}

async function writeQueue(data: NotificationQueueData) {
  await writeAtomicJson(queuePath(), notificationStoreSchema.parse(data), () =>
    console.error("[Solen] Notification temporary-file cleanup failed."));
}

export async function enqueueScheduleNotifications(
  items: LocalScheduleItem[],
  firedAtMs = Date.now()
): Promise<ScheduleNotification[]> {
  return withLocalFileLock(queuePath(), () => enqueueLocked(items, firedAtMs));
}

async function enqueueLocked(items: LocalScheduleItem[], firedAtMs: number): Promise<ScheduleNotification[]> {
  if (items.length === 0) return [];

  const data = await readQueue();
  const existingIds = new Set(data.notifications.map((item) => item.id));
  const notifications = items
    .map((item) => ({
      id: `${item.id}:${item.nextFireAtMs}`,
      scheduleId: item.id,
      title: item.title,
      summary: formatScheduleForPrompt(item),
      recurrence: item.recurrence,
      firedAtMs,
      readAtMs: null,
    }))
    .filter((item) => !existingIds.has(item.id));

  if (notifications.length === 0) return [];

  await writeQueue({
    // Retain occurrence IDs so replaying an unacknowledged outbox cannot duplicate delivery.
    notifications: [...data.notifications, ...notifications],
  });
  return notifications;
}

export async function drainUnreadScheduleNotifications(
  readAtMs = Date.now()
): Promise<ScheduleNotification[]> {
  return withLocalFileLock(queuePath(), () => drainLocked(readAtMs));
}

async function drainLocked(readAtMs: number): Promise<ScheduleNotification[]> {
  const data = await readQueue();
  const unread = data.notifications.filter((item) => item.readAtMs === null);
  if (unread.length === 0) return [];

  const unreadIds = new Set(unread.map((item) => item.id));
  await writeQueue({
    notifications: data.notifications.map((item) =>
      unreadIds.has(item.id) ? { ...item, readAtMs } : item
    ),
  });
  return unread;
}
