import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { withLocalFileLock, writeAtomicJson } from "@/lib/storage/local-file";
import { createPressureState, type PressureState } from "./pressure";

const bucket = z.enum(["attention", "concern", "planning", "follow_up", "connection"]);
const finite = z.number().finite();
const label = z.string().trim().min(1);
const stateSchema = z.object({
  pressures: z.object({
    attention: finite.min(0).max(1),
    concern: finite.min(0).max(1),
    planning: finite.min(0).max(1),
    follow_up: finite.min(0).max(1),
    connection: finite.min(0).max(1),
  }),
  signals: z.array(
    z.object({
      key: label,
      bucket,
      topic: label,
      weight: finite.positive().optional(),
      confidence: finite.min(0).max(1).optional(),
      createdAtMs: finite,
      maxAgeMs: finite.nonnegative().optional(),
    })
  ),
  contributions: z.array(z.object({ bucket, topic: label, contentKey: label, spokenAtMs: finite })),
  energy: finite.min(0).max(1),
  lastTickMs: finite.optional(),
  lastSpokenAtMs: finite.optional(),
  userBusy: z.boolean().optional(),
  userBusyChangedAtMs: finite.optional(),
  dismissals: z
    .array(
      z.object({ bucket, topic: label, contentKey: label, dismissedAtMs: finite, untilMs: finite })
    )
    .optional(),
  snoozes: z.array(z.object({ bucket, topic: label.nullable(), untilMs: finite })).optional(),
});

export function autonomyDirectory() {
  return process.env.SOLEN_AUTONOMY_STORE_DIR || path.join(process.cwd(), ".solen");
}

export async function readLocalJson(file: string): Promise<unknown | undefined> {
  try {
    return JSON.parse(
      await readFile(
        /*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ autonomyDirectory(), file),
        "utf8"
      )
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

export async function writeLocalJson(file: string, value: unknown) {
  const directory = autonomyDirectory();
  const target = path.join(/*turbopackIgnore: true*/ directory, file);
  await writeAtomicJson(target, value, () =>
    console.error(JSON.stringify({ event: "autonomy.temp_cleanup_failed", timestampMs: Date.now() })));
}

/** Exclusive directory lock covers the whole read-modify-write transaction across processes. */
export async function withAutonomyLock<T>(name: string, task: () => Promise<T>): Promise<T> {
  return withLocalFileLock(
    path.join(/*turbopackIgnore: true*/ autonomyDirectory(), name), task
  );
}

export async function loadPressureState(): Promise<PressureState> {
  const value = await readLocalJson("pressure-state.json");
  if (value === undefined) return { ...createPressureState(), userBusy: false };
  // Backfill buckets added after this file was last written, e.g. "connection" — not corruption.
  const record = value as { pressures?: Record<string, number> };
  return stateSchema.parse({
    ...record,
    pressures: { ...createPressureState().pressures, ...record.pressures },
  });
}
export async function savePressureState(state: PressureState): Promise<void> {
  await writeLocalJson("pressure-state.json", stateSchema.parse(state));
}
