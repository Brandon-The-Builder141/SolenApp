import { z } from "zod";
import { readLocalJson, withAutonomyLock, writeLocalJson } from "./local-store";

const OUTBOX_FILE = "autonomy-outbox.json";

const messageSchema = z.object({
  id: z.string(),
  topic: z.string(),
  bucket: z.string(),
  content: z.string(),
  createdAtMs: z.number().finite(),
  readAtMs: z.number().finite().nullable(),
});
const outboxSchema = z.object({ messages: z.array(messageSchema) });

export type AutonomyMessage = z.infer<typeof messageSchema>;

async function readOutbox(): Promise<AutonomyMessage[]> {
  const value = await readLocalJson(OUTBOX_FILE);
  return value === undefined ? [] : outboxSchema.parse(value).messages;
}

async function writeOutbox(messages: AutonomyMessage[]) {
  await writeLocalJson(OUTBOX_FILE, outboxSchema.parse({ messages }));
}

export async function enqueueAutonomyMessage(input: {
  topic: string;
  bucket: string;
  content: string;
  createdAtMs: number;
}): Promise<AutonomyMessage> {
  return withAutonomyLock("autonomy-outbox", async () => {
    const messages = await readOutbox();
    const message: AutonomyMessage = {
      id: crypto.randomUUID(),
      topic: input.topic,
      bucket: input.bucket,
      content: input.content,
      createdAtMs: input.createdAtMs,
      readAtMs: null,
    };
    // Bounded so a long-unopened app can't grow this file without limit.
    await writeOutbox([...messages, message].slice(-200));
    return message;
  });
}

export async function drainUnreadAutonomyMessages(readAtMs = Date.now()): Promise<AutonomyMessage[]> {
  return withAutonomyLock("autonomy-outbox", async () => {
    const messages = await readOutbox();
    const unread = messages.filter((message) => message.readAtMs === null);
    if (unread.length === 0) return [];

    const unreadIds = new Set(unread.map((message) => message.id));
    const updated = messages.map((message) =>
      unreadIds.has(message.id) ? { ...message, readAtMs } : message
    );
    await writeOutbox(updated);
    return updated.filter((message) => unreadIds.has(message.id));
  });
}
