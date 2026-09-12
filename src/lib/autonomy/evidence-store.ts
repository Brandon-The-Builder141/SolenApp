import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { listLocalSchedules } from "@/lib/scheduling/local-store";
import type { ScheduleNotification } from "@/lib/scheduling/notification-queue";
import type { ConversationEvidence, ReminderEvidence, TopicKeywords } from "./signal-adapters";
import { readLocalJson, withAutonomyLock, writeLocalJson } from "./local-store";
import { extractConversationTopics } from "./topic-extraction";

const journalSchema = z.object({
  messages: z.array(
    z.object({
      id: z.string(),
      conversationId: z.string(),
      role: z.enum(["user", "assistant"]),
      content: z.string(),
      createdAtMs: z.number().finite(),
    })
  ),
  lastInteractionAtMs: z.number().finite().optional(),
});
async function readJournal() {
  return journalSchema.parse((await readLocalJson("autonomy-chat.json")) ?? { messages: [] });
}

export async function recordChatObservation(
  content: string,
  conversationId?: string | null,
  nowMs = Date.now()
) {
  await withAutonomyLock("chat-observation", async () => {
    const journal = await readJournal();
    const previous = journal.messages[journal.messages.length - 1];
    // Without an explicit conversation ID, new activity after 30 minutes starts an observation session.
    const session =
      conversationId ||
      (previous && nowMs - previous.createdAtMs < 30 * 60000
        ? previous.conversationId
        : crypto.randomUUID());
    await writeLocalJson("autonomy-chat.json", {
      messages: [
        ...journal.messages,
        {
          id: crypto.randomUUID(),
          conversationId: session,
          role: "user",
          content,
          createdAtMs: nowMs,
        },
      ]
        .filter((message) => nowMs - message.createdAtMs <= 90 * 86400000)
        .slice(-10000),
      lastInteractionAtMs: nowMs,
    });
  });
}

export interface AutonomyEvidence {
  reminders: ReminderEvidence;
  messages: ConversationEvidence[];
  topics: TopicKeywords[];
}
export async function loadAutonomyEvidence(): Promise<AutonomyEvidence> {
  const journal = await readJournal();
  const directory = process.env.SOLEN_SCHEDULE_STORE_DIR || path.join(process.cwd(), ".solen");
  let notifications: ScheduleNotification[] = [];
  try {
    const data = JSON.parse(
      await readFile(
        /*turbopackIgnore: true*/ path.join(directory, "schedule-notifications.json"),
        "utf8"
      )
    );
    if (!Array.isArray(data.notifications)) throw new Error("Invalid notification queue");
    notifications = data.notifications;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const topics = extractConversationTopics(journal.messages);
  return {
    reminders: {
      schedules: await listLocalSchedules(250),
      notifications,
      lastInteractionAtMs: journal.lastInteractionAtMs,
    },
    messages: journal.messages,
    topics,
  };
}
