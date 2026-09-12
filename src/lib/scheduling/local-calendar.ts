export const RECURRENCES = ["once", "hourly", "daily", "weekdays", "weekly", "monthly", "yearly"] as const;

export type Recurrence = (typeof RECURRENCES)[number];

export interface LocalScheduleItem {
  id: string;
  title: string;
  details?: string;
  nextFireAtMs: number;
  recurrence: Recurrence;
  timezone: string;
  createdAtMs: number;
  updatedAtMs: number;
  active: boolean;
}

const UNIT_MS: Record<string, number> = {
  m: 60_000,
  min: 60_000,
  mins: 60_000,
  minute: 60_000,
  minutes: 60_000,
  h: 3_600_000,
  hr: 3_600_000,
  hrs: 3_600_000,
  hour: 3_600_000,
  hours: 3_600_000,
  d: 86_400_000,
  day: 86_400_000,
  days: 86_400_000,
  w: 604_800_000,
  week: 604_800_000,
  weeks: 604_800_000,
};

const RELATIVE_RE = /^\+?\s*(\d+(?:\.\d+)?)\s*([a-z]+)$/i;
const ISO_NAIVE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/;

export class LocalScheduleError extends Error {}

export function validTimezone(timezone: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
}

export function parseScheduleWhen(input: string, timezone = "UTC", nowMs = Date.now()) {
  const raw = input.trim();
  if (!raw) throw new LocalScheduleError("Missing schedule time.");

  const relative = raw.match(RELATIVE_RE);
  if (relative) {
    const amount = Number(relative[1]);
    const unit = UNIT_MS[relative[2].toLowerCase()];
    if (!unit) throw new LocalScheduleError(`Unsupported time unit "${relative[2]}".`);
    return nowMs + amount * unit;
  }

  const naive = raw.match(ISO_NAIVE_RE);
  if (naive) {
    return wallTimeToUtcMs(
      {
        year: Number(naive[1]),
        month: Number(naive[2]),
        day: Number(naive[3]),
        hour: naive[4] === undefined ? 9 : Number(naive[4]),
        minute: naive[5] === undefined ? 0 : Number(naive[5]),
        second: naive[6] === undefined ? 0 : Number(naive[6]),
      },
      validTimezone(timezone) ? timezone : "UTC"
    );
  }

  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) throw new LocalScheduleError(`Could not read schedule time "${input}".`);
  return parsed;
}

export function nextOccurrenceMs(fromMs: number, recurrence: Recurrence, timezone = "UTC") {
  if (recurrence === "once") return null;
  if (recurrence === "hourly") return fromMs + 3_600_000;

  const tz = validTimezone(timezone) ? timezone : "UTC";
  const parts = wallParts(fromMs, tz);
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));

  if (recurrence === "daily") date.setUTCDate(date.getUTCDate() + 1);
  if (recurrence === "weekly") date.setUTCDate(date.getUTCDate() + 7);
  if (recurrence === "weekdays") {
    do {
      date.setUTCDate(date.getUTCDate() + 1);
    } while ([0, 6].includes(date.getUTCDay()));
  }
  if (recurrence === "monthly") date.setUTCMonth(date.getUTCMonth() + 1);
  if (recurrence === "yearly") date.setUTCFullYear(date.getUTCFullYear() + 1);

  return wallTimeToUtcMs(
    {
      year: date.getUTCFullYear(),
      month: date.getUTCMonth() + 1,
      day: date.getUTCDate(),
      hour: parts.hour,
      minute: parts.minute,
      second: parts.second,
    },
    tz
  );
}

export function rollScheduleForward(item: LocalScheduleItem, nowMs = Date.now()): LocalScheduleItem {
  if (item.recurrence === "once") return { ...item, active: false, updatedAtMs: nowMs };

  let next = nextOccurrenceMs(item.nextFireAtMs, item.recurrence, item.timezone);
  let guard = 0;
  while (next !== null && next <= nowMs && guard < 1000) {
    next = nextOccurrenceMs(next, item.recurrence, item.timezone);
    guard += 1;
  }

  if (next === null) return { ...item, active: false, updatedAtMs: nowMs };
  return { ...item, nextFireAtMs: next, updatedAtMs: nowMs };
}

export function dueScheduleItems(items: LocalScheduleItem[], nowMs = Date.now()) {
  return items.filter((item) => item.active && item.nextFireAtMs <= nowMs);
}

function wallParts(ms: number, timezone: string) {
  const values: Record<string, string> = {};
  for (const part of new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(ms))) {
    if (part.type !== "literal") values[part.type] = part.value;
  }

  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour) % 24,
    minute: Number(values.minute),
    second: Number(values.second),
  };
}

function timezoneOffsetMs(date: Date, timezone: string) {
  const parts = wallParts(date.getTime(), timezone);
  const wallAsUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second
  );
  return wallAsUtc - date.getTime();
}

function wallTimeToUtcMs(
  parts: { year: number; month: number; day: number; hour: number; minute: number; second: number },
  timezone: string
) {
  const guess = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  const firstOffset = timezoneOffsetMs(new Date(guess), timezone);
  const corrected = guess - firstOffset;
  const secondOffset = timezoneOffsetMs(new Date(corrected), timezone);
  return secondOffset === firstOffset ? corrected : guess - secondOffset;
}
