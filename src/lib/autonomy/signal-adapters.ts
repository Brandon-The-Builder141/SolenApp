import type { PressureProposal, PressureSignal } from "./pressure";
import type { LocalScheduleItem } from "@/lib/scheduling/local-calendar";
import type { ScheduleNotification } from "@/lib/scheduling/notification-queue";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
export interface AdaptedPressure {
  signal: PressureSignal;
  proposal: PressureProposal;
  evidence: { sourceIds: string[]; reason: string };
}
export interface ReminderEvidence {
  schedules: LocalScheduleItem[];
  notifications: ScheduleNotification[];
  lastInteractionAtMs?: number;
  handledOccurrenceIds?: string[];
}
export interface ConversationEvidence {
  id: string;
  conversationId: string;
  role: "user" | "assistant";
  content: string;
  createdAtMs: number;
}
export interface TopicKeywords {
  topic: string;
  keywords: string[];
}

function result(
  bucket: PressureSignal["bucket"],
  topic: string,
  key: string,
  createdAtMs: number,
  confidence: number,
  relevance: number,
  weight: number,
  sourceIds: string[],
  reason: string,
  maxAgeMs: number = 7 * DAY
): AdaptedPressure {
  return {
    signal: { key, bucket, topic, createdAtMs, confidence, weight, maxAgeMs },
    proposal: {
      bucket,
      topic,
      contentKey: key,
      relevance,
      providesNewInfo: true,
      questionCount: 0,
      urgent: false,
    },
    evidence: { sourceIds, reason },
  };
}
function validTime(time: number, now: number) {
  return Number.isFinite(time) && time <= now;
}
function normalized(text: string) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}
function keyFor(source: string, ...parts: (string | number)[]) {
  return `${source}:${parts.map((part) => encodeURIComponent(String(part))).join(":")}`;
}

/** Confidence measures schedule-age certainty, not whether the user completed the real-world task. */
export function adaptReminderSignals(input: ReminderEvidence, nowMs: number): AdaptedPressure[] {
  if (!Number.isFinite(nowMs)) return [];
  const occurrences = new Map<string, { title: string; due: number; fired?: number }>();
  for (const item of input.schedules) {
    if (item.active && validTime(item.nextFireAtMs, nowMs))
      occurrences.set(`${item.id}:${item.nextFireAtMs}`, {
        title: item.title,
        due: item.nextFireAtMs,
      });
  }
  for (const item of input.notifications) {
    // Queue IDs retain the original occurrence time even after recurring schedules roll forward.
    const prefix = `${item.scheduleId}:`;
    const suffix = item.id.startsWith(prefix) ? item.id.slice(prefix.length) : "";
    const due = /^\d+$/.test(suffix) ? Number(suffix) : NaN;
    if (validTime(due, nowMs) && validTime(item.firedAtMs, nowMs))
      occurrences.set(item.id, { title: item.title, due, fired: item.firedAtMs });
  }
  const handled = new Set(input.handledOccurrenceIds ?? []);
  const output: AdaptedPressure[] = [];
  for (const [id, item] of occurrences) {
    const topic = normalized(item.title);
    if (!topic || handled.has(id)) continue;
    const fired = item.fired !== undefined;
    if (
      fired &&
      (!validTime(input.lastInteractionAtMs ?? NaN, nowMs) ||
        input.lastInteractionAtMs! >= item.fired!)
    )
      continue;
    const eligibleAt = fired ? item.fired! + HOUR / 2 : item.due + HOUR;
    if (nowMs < eligibleAt || nowMs - eligibleAt > 7 * DAY) continue;
    const severity = Math.min(1, Math.max(0, nowMs - item.due) / (24 * HOUR));
    output.push(
      result(
        "follow_up",
        topic,
        keyFor("reminder", id),
        eligibleAt,
        0.55 + 0.35 * severity,
        0.65 + 0.25 * severity,
        1 + 3 * severity,
        [id],
        fired
          ? "Reminder fired; no recorded interaction since firing."
          : "Active reminder occurrence is at least one hour overdue."
      )
    );
  }
  return output;
}

const WORK =
  /\b(working|building|project|decid\w*|blocker|blocked|stuck|trying|finish\w*|launch\w*|fix\w*|plan\w*)\b/i;
const RESOLVED =
  /\b(done|fixed|handled|resolved|completed|finished|shipped|cancelled|canceled|abandoned)\b/i;
const UNRESOLVED =
  /\b(not|never|isn t|wasn t|haven t|hasn t|still|almost|nearly|when|if|once|until|need|want|hope|should|could|would|will|can|must)\b/i;

function mentions(text: string, keywords: string[]) {
  const words = ` ${normalized(text)} `;
  return keywords.some((keyword) => {
    const term = normalized(keyword);
    return term && words.includes(` ${term} `);
  });
}
function topicHistory(messages: ConversationEvidence[], definition: TopicKeywords, nowMs: number) {
  const seen = new Set<string>();
  return messages
    .filter((message) => {
      if (
        !message.id ||
        !message.conversationId ||
        seen.has(message.id) ||
        message.role !== "user" ||
        !validTime(message.createdAtMs, nowMs) ||
        nowMs - message.createdAtMs > 90 * DAY
      )
        return false;
      seen.add(message.id);
      return mentions(message.content, definition.keywords);
    })
    .sort((a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id));
}
function isResolved(message: ConversationEvidence, definition: TopicKeywords) {
  return message.content.split(/[.!?;\n]+/).some((sentence) => {
    const text = normalized(sentence);
    return mentions(sentence, definition.keywords) && RESOLVED.test(text) && !UNRESOLVED.test(text);
  });
}
function openHistory(messages: ConversationEvidence[], definition: TopicKeywords, nowMs: number) {
  const history = topicHistory(messages, definition, nowMs);
  let lastResolved = -1;
  history.forEach((message, index) => {
    if (isResolved(message, definition)) lastResolved = index;
  });
  return history.slice(lastResolved + 1);
}

/** Planning: evidence of unfinished work and an unusual pause, not evidence of emotional distress. */
export function adaptStalledConversationSignals(
  messages: ConversationEvidence[],
  topics: TopicKeywords[],
  nowMs: number
): AdaptedPressure[] {
  if (!Number.isFinite(nowMs)) return [];
  return topics.flatMap((definition) => {
    const history = openHistory(messages, definition, nowMs);
    if (
      !normalized(definition.topic) ||
      history.length < 3 ||
      !history.some((message) => WORK.test(message.content))
    )
      return [];
    const gaps = history
      .slice(1)
      .map((message, index) => message.createdAtMs - history[index].createdAtMs)
      .filter((gap) => gap >= HOUR);
    if (gaps.length < 2) return [];
    gaps.sort((a, b) => a - b);
    const middle = Math.floor(gaps.length / 2);
    const pace = gaps.length % 2 ? gaps[middle] : (gaps[middle - 1] + gaps[middle]) / 2;
    const latest = history[history.length - 1];
    const threshold = Math.max(2 * DAY, 3 * pace);
    const silence = nowMs - latest.createdAtMs;
    if (silence < threshold || silence - threshold > 7 * DAY) return [];
    const confidence =
      0.45 + 0.2 * Math.min(1, gaps.length / 5) + 0.15 * Math.min(1, silence / threshold - 1);
    const relevance = 0.65 + 0.2 * Math.min(1, silence / threshold - 1);
    return [
      result(
        "planning",
        normalized(definition.topic),
        keyFor("stalled", normalized(definition.topic), latest.id),
        latest.createdAtMs + threshold,
        confidence,
        relevance,
        2 + Math.min(1, silence / threshold - 1),
        history.map((message) => message.id),
        `Topic silent for ${silence}ms; observed median pace ${pace}ms, trigger ${threshold}ms.`
      ),
    ];
  });
}

/** Concern means recurring unresolved work, not an inferred psychological condition. */
export function adaptRepeatedUnresolvedSignals(
  messages: ConversationEvidence[],
  topics: TopicKeywords[],
  nowMs: number
): AdaptedPressure[] {
  if (!Number.isFinite(nowMs)) return [];
  return topics.flatMap((definition) => {
    const history = openHistory(messages, definition, nowMs);
    const conversations = new Set(history.map((message) => message.conversationId));
    const latest = history[history.length - 1];
    if (
      !normalized(definition.topic) ||
      conversations.size < 3 ||
      !latest ||
      nowMs - latest.createdAtMs > 7 * DAY ||
      !history.some((message) => WORK.test(message.content))
    )
      return [];
    const recurrence = Math.min(1, (conversations.size - 3) / 4);
    const recency = 1 - (nowMs - latest.createdAtMs) / (7 * DAY);
    return [
      result(
        "concern",
        normalized(definition.topic),
        keyFor("unresolved", normalized(definition.topic), history[0].id),
        latest.createdAtMs,
        0.6 + 0.25 * recurrence,
        0.65 + 0.2 * recency,
        2 + 2 * recurrence,
        history.map((message) => message.id),
        `Mentioned in ${conversations.size} separate conversations with no explicit topic resolution in supplied history.`
      ),
    ];
  });
}

const IDLE_CONNECTION_THRESHOLD = 2 * HOUR;

/**
 * Connection: a casual, low-stakes urge to check in or share a thought during a quiet stretch —
 * not a task nudge. Eligible after a couple hours of silence; actual cadence beyond that is set
 * by the daily cap and the shared 45-minute "recently spoke" cooldown, not by this threshold.
 * Only fires when there is a real recurring topic to ground the message in.
 */
export function adaptIdleConnectionSignals(
  reminders: ReminderEvidence,
  messages: ConversationEvidence[],
  topics: TopicKeywords[],
  nowMs: number
): AdaptedPressure[] {
  if (!Number.isFinite(nowMs)) return [];
  const lastInteractionAtMs = reminders.lastInteractionAtMs;
  if (!validTime(lastInteractionAtMs ?? NaN, nowMs)) return [];

  const idleMs = nowMs - lastInteractionAtMs!;
  if (idleMs < IDLE_CONNECTION_THRESHOLD || idleMs - IDLE_CONNECTION_THRESHOLD > 7 * DAY) return [];

  const topic = topics[0];
  if (!topic || !normalized(topic.topic)) return [];

  const recentUserMessageIds = messages
    .filter((message) => message.role === "user" && validTime(message.createdAtMs, nowMs))
    .slice(-5)
    .map((message) => message.id);

  return [
    result(
      "connection",
      normalized(topic.topic),
      keyFor("connection", normalized(topic.topic)),
      lastInteractionAtMs! + IDLE_CONNECTION_THRESHOLD,
      0.75,
      0.7,
      3.5,
      recentUserMessageIds,
      `No user activity for over ${Math.round(idleMs / HOUR)}h; last known focus was "${topic.topic}". This is a casual, low-stakes check-in, idea, or tip, not a task nudge.`,
      24 * HOUR
    ),
  ];
}
