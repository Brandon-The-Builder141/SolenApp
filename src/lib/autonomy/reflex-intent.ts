import { loadPressureState, savePressureState, withAutonomyLock } from "./local-store";
import { DEFAULT_PRESSURE_THRESHOLDS, setUserBusy, snoozePressureTopic, type PressureBucket } from "./pressure";

export type AutonomyReflexIntent =
  | { name: "user_busy_on" }
  | { name: "user_busy_off" }
  | { name: "snooze_all"; durationMs: number };

// Order matters: "not busy anymore" must not also match the busy-on pattern.
const BUSY_OFF_PATTERN =
  /\b(?:i'?m|i am)\s+(?:free|available|back)(?:\s+now)?\b|\bnot busy anymore\b|\bi'?m done(?: with (?:my|the) meeting)?\b/i;
const BUSY_ON_PATTERN =
  /\b(?:i'?m|i am)\s+(?:busy|in a meeting|driving|slammed|swamped|heads?[\s-]*down)\b|\bdo not disturb\b|\bdnd\b/i;
const SNOOZE_PATTERN =
  /\b(?:stop (?:notifying|reminding|bugging|bothering) me|leave me alone|snooze (?:notifications|reminders|everything)|quiet down|go quiet)\b/i;

const DEFAULT_SNOOZE_MS = 2 * 60 * 60 * 1000;
const WORD_AMOUNTS: Record<string, string> = { a: "1", an: "1", half: "0.5" };

function extractSnoozeDurationMs(text: string): number {
  const match = text.match(
    /\bfor\s+(a|an|half|\d+(?:\.\d+)?)\s*(minutes?|mins?|hours?|hrs?|days?)\b/i
  );
  if (!match) return DEFAULT_SNOOZE_MS;
  const amount = Number.parseFloat(WORD_AMOUNTS[match[1].toLowerCase()] ?? match[1]);
  const unit = match[2].toLowerCase();
  const unitMs = unit.startsWith("day") ? 86400000 : unit.startsWith("h") ? 3600000 : 60000;
  return Number.isFinite(amount) && amount > 0 ? amount * unitMs : DEFAULT_SNOOZE_MS;
}

/** Fast, unambiguous pressure/autonomy controls that don't need a round trip through the LLM. */
export function detectAutonomyReflexIntent(text: string): AutonomyReflexIntent | null {
  if (SNOOZE_PATTERN.test(text)) return { name: "snooze_all", durationMs: extractSnoozeDurationMs(text) };
  if (BUSY_OFF_PATTERN.test(text)) return { name: "user_busy_off" };
  if (BUSY_ON_PATTERN.test(text)) return { name: "user_busy_on" };
  return null;
}

function formatDuration(durationMs: number): string {
  const minutes = Math.round(durationMs / 60000);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = minutes / 60;
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1)} hour${hours === 1 ? "" : "s"}`;
}

/** Applies the intent under the same pressure-tick lock the observation loop uses, and persists it. */
export async function applyAutonomyReflexIntent(
  intent: AutonomyReflexIntent,
  nowMs = Date.now()
): Promise<string> {
  return withAutonomyLock("pressure-tick", async () => {
    let state = await loadPressureState();

    if (intent.name === "user_busy_on") {
      await savePressureState(setUserBusy(state, true, nowMs));
      return "Got it — I'll hold off on anything non-urgent until you're free.";
    }

    if (intent.name === "user_busy_off") {
      await savePressureState(setUserBusy(state, false, nowMs));
      return "Good to know you're free again.";
    }

    for (const bucket of Object.keys(DEFAULT_PRESSURE_THRESHOLDS) as PressureBucket[]) {
      state = snoozePressureTopic(state, bucket, null, intent.durationMs, nowMs);
    }
    await savePressureState(state);
    return `Okay, I won't reach out proactively for ${formatDuration(intent.durationMs)}.`;
  });
}
