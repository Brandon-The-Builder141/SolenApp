import { appendFile, readFile } from "node:fs/promises";
import path from "node:path";
import { autonomyDirectory, withAutonomyLock } from "./local-store";
import type { AutonomyDecisionLog } from "./tick";

export interface AutonomyDeliveryLog {
  event:
    | "autonomy.delivered"
    | "autonomy.dreamed"
    | "autonomy.generation_rejected"
    | "autonomy.generation_failed";
  observationOnly: boolean;
  timestampMs: number;
  topic: string;
  bucket: string;
  contentKey: string;
  reason?: string;
}

export type ObservationLogEntry =
  | AutonomyDecisionLog
  | AutonomyDeliveryLog
  | {
      event: "autonomy.tick_completed" | "autonomy.tick_failed";
      observationOnly: true;
      timestampMs: number;
      candidates?: number;
      decisions?: number;
      stage?: string;
      errorName?: string;
      errorCode?: string;
    };

export async function appendAutonomyLog(entries: ObservationLogEntry[]): Promise<void> {
  if (!entries.length) return;
  await withAutonomyLock("observation-log", async () => {
    await appendFile(
      /*turbopackIgnore: true*/ path.join(
        /*turbopackIgnore: true*/ autonomyDirectory(),
        "autonomy-log.jsonl"
      ),
      entries.map((entry) => JSON.stringify(entry)).join("\n") + "\n",
      "utf8"
    );
  });
}

export async function readAutonomyLog(): Promise<ObservationLogEntry[]> {
  try {
    const text = await readFile(
      /*turbopackIgnore: true*/ path.join(
        /*turbopackIgnore: true*/ autonomyDirectory(),
        "autonomy-log.jsonl"
      ),
      "utf8"
    );
    return text
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line) as ObservationLogEntry);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}
