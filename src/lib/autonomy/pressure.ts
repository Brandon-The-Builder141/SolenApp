export type PressureBucket = "attention" | "concern" | "planning" | "follow_up" | "connection";

export interface PressureSignal {
  key: string;
  bucket: PressureBucket;
  topic: string;
  weight?: number;
  confidence?: number;
  createdAtMs: number;
  maxAgeMs?: number;
}

export interface PressureProposal {
  bucket: PressureBucket;
  topic: string;
  relevance: number;
  providesNewInfo: boolean;
  questionCount?: number;
  urgent?: boolean;
  contentKey: string;
}

export interface PressureContribution {
  topic: string;
  bucket: PressureBucket;
  contentKey: string;
  spokenAtMs: number;
}

export interface PressureState {
  dismissals?: PressureDismissal[];
  snoozes?: PressureSnooze[];
  userBusy?: boolean;
  userBusyChangedAtMs?: number;
  pressures: Record<PressureBucket, number>;
  signals: PressureSignal[];
  contributions: PressureContribution[];
  lastTickMs?: number;
  lastSpokenAtMs?: number;
  energy: number;
}

export interface QuietHours {
  startHour: number;
  endHour: number;
}
export interface PressureEvaluationOptions {
  quietHours?: QuietHours;
  /** Epoch ms of the user's last message/interaction, independent of when Solen last spoke. */
  lastUserActivityMs?: number;
}
export interface PressureDismissal {
  bucket: PressureBucket;
  topic: string;
  contentKey: string;
  dismissedAtMs: number;
  untilMs: number;
}
export interface PressureSnooze {
  bucket: PressureBucket;
  topic: string | null;
  untilMs: number;
}

/** Uses the host's local clock. Start is inclusive, end exclusive; equal hours disable the range. */
export function isWithinQuietHours(quietHours: QuietHours, nowMs = Date.now()): boolean {
  if (!validQuietHours(quietHours) || !Number.isFinite(new Date(nowMs).getTime()))
    throw new RangeError("Invalid quiet hours or timestamp");
  const hour = new Date(nowMs).getHours();
  return quietHours.startHour < quietHours.endHour
    ? hour >= quietHours.startHour && hour < quietHours.endHour
    : quietHours.startHour > quietHours.endHour &&
        (hour >= quietHours.startHour || hour < quietHours.endHour);
}

function validQuietHours(config: QuietHours) {
  return [config.startHour, config.endHour].every(
    (hour) => Number.isInteger(hour) && hour >= 0 && hour < 24
  );
}

function suppressionUntil(nowMs: number, durationMs: number) {
  if (
    !Number.isFinite(nowMs) ||
    !Number.isFinite(durationMs) ||
    durationMs < 0 ||
    !Number.isFinite(nowMs + durationMs)
  )
    throw new RangeError("Invalid suppression duration or timestamp");
  return nowMs + durationMs;
}

export function recordPressureDismissal(
  state: PressureState,
  proposal: PressureProposal,
  nowMs = Date.now(),
  durationMs = 72 * 60 * 60 * 1000
): PressureState {
  const untilMs = suppressionUntil(nowMs, durationMs);
  validateTarget(proposal.bucket, proposal.topic);
  if (typeof proposal.contentKey !== "string" || !proposal.contentKey.trim())
    throw new RangeError("Invalid content key");
  return {
    ...state,
    dismissals: [
      ...(state.dismissals ?? []).filter((entry) => entry.untilMs > nowMs),
      {
        bucket: proposal.bucket,
        topic: proposal.topic,
        contentKey: proposal.contentKey,
        dismissedAtMs: nowMs,
        untilMs,
      },
    ],
  };
}

/** A null topic snoozes the entire bucket. Urgency does not override explicit snoozes. */
export function snoozePressureTopic(
  state: PressureState,
  bucket: PressureBucket,
  topic: string | null,
  durationMs: number,
  nowMs = Date.now()
): PressureState {
  validateTarget(bucket, topic);
  const untilMs = suppressionUntil(nowMs, durationMs);
  return {
    ...state,
    snoozes: [
      ...(state.snoozes ?? []).filter(
        (entry) => entry.untilMs > nowMs && !(entry.bucket === bucket && entry.topic === topic)
      ),
      { bucket, topic, untilMs },
    ],
  };
}

export function setUserBusy(
  state: PressureState,
  isBusy: boolean,
  nowMs = Date.now()
): PressureState {
  if (typeof isBusy !== "boolean" || !Number.isFinite(nowMs))
    throw new RangeError("Invalid busy state");
  return { ...state, userBusy: isBusy, userBusyChangedAtMs: nowMs };
}

function validateTarget(bucket: PressureBucket, topic: string | null) {
  if (
    !Object.hasOwn(DEFAULT_PRESSURE_THRESHOLDS, bucket) ||
    (topic !== null && (typeof topic !== "string" || !topic.trim()))
  )
    throw new RangeError("Invalid pressure target");
}

export interface PressureDecision {
  allowed: boolean;
  reasons: string[];
  pressure: number;
  threshold: number;
}

const HOUR = 60 * 60 * 1000;

export const DEFAULT_PRESSURE_THRESHOLDS: Record<PressureBucket, number> = {
  attention: 0.68,
  concern: 0.72,
  planning: 0.62,
  follow_up: 0.66,
  connection: 0.55,
};

const DECAY_PER_HOUR: Record<PressureBucket, number> = {
  attention: 0.42,
  concern: 0.22,
  planning: 0.3,
  follow_up: 0.26,
  connection: 0.2,
};

const RELEASE_FRACTION: Record<PressureBucket, number> = {
  attention: 0.7,
  concern: 0.55,
  planning: 0.62,
  follow_up: 0.65,
  connection: 0.8,
};

const USER_ACTIVITY_QUIET_MS = 30 * 60 * 1000;
// Connection has room to speak up more than once across a quiet day; the 45-minute
// "recently spoke" cooldown (see below) is what actually paces it, not this cap.
const DAILY_CONTRIBUTION_CAP_PER_BUCKET: Record<PressureBucket, number> = {
  attention: 2,
  concern: 2,
  planning: 2,
  follow_up: 2,
  connection: 4,
};

export function createPressureState(): PressureState {
  return {
    pressures: { attention: 0, concern: 0, planning: 0, follow_up: 0, connection: 0 },
    signals: [],
    contributions: [],
    energy: 1,
  };
}

export function ingestPressureSignal(
  state: PressureState,
  signal: PressureSignal,
  nowMs = Date.now()
): PressureState {
  if (!Number.isFinite(nowMs) || !validSignal(signal)) return state;
  if (signal.confidence !== undefined && signal.confidence < 0.35) return state;

  const next = tickPressure(state, nowMs);
  if (!liveSignal(signal, nowMs) || next.signals.some((existing) => existing.key === signal.key))
    return next;
  const confidence = signal.confidence ?? 1;
  const weight = signal.weight ?? 1;
  return {
    ...next,
    signals: [...next.signals, signal].slice(-40),
    pressures: {
      ...next.pressures,
      [signal.bucket]: Math.min(1, next.pressures[signal.bucket] + weight * confidence * 0.22),
    },
  };
}

export function tickPressure(state: PressureState, nowMs = Date.now()): PressureState {
  const lastTickMs = state.lastTickMs ?? nowMs;
  const elapsedHours = Math.max(0, nowMs - lastTickMs) / HOUR;
  const pressures = { ...state.pressures };
  const signals = state.signals.filter((signal) => liveSignal(signal, nowMs));

  for (const bucket of Object.keys(pressures) as PressureBucket[]) {
    pressures[bucket] = signals.some((signal) => signal.bucket === bucket)
      ? clamp01(pressures[bucket] * Math.exp(-DECAY_PER_HOUR[bucket] * elapsedHours))
      : 0;
  }

  return {
    ...state,
    lastTickMs: nowMs,
    energy: clamp01(state.energy + elapsedHours * 0.18),
    pressures,
    signals,
    contributions: state.contributions.filter((entry) => nowMs - entry.spokenAtMs <= 72 * HOUR),
    dismissals: (state.dismissals ?? []).filter((entry) => entry.untilMs > nowMs),
    snoozes: (state.snoozes ?? []).filter((entry) => entry.untilMs > nowMs),
  };
}

export function evaluatePressureProposal(
  state: PressureState,
  proposal: PressureProposal,
  nowMs = Date.now(),
  options: PressureEvaluationOptions = {}
): PressureDecision {
  if (
    !Number.isFinite(new Date(nowMs).getTime()) ||
    (options.quietHours !== undefined && !validQuietHours(options.quietHours)) ||
    (options.lastUserActivityMs !== undefined && !Number.isFinite(options.lastUserActivityMs)) ||
    !Object.hasOwn(DEFAULT_PRESSURE_THRESHOLDS, proposal.bucket) ||
    typeof proposal.topic !== "string" ||
    !proposal.topic.trim() ||
    typeof proposal.contentKey !== "string" ||
    !proposal.contentKey.trim() ||
    !Number.isFinite(proposal.relevance) ||
    proposal.relevance < 0 ||
    proposal.relevance > 1 ||
    (proposal.questionCount !== undefined &&
      (!Number.isInteger(proposal.questionCount) || proposal.questionCount < 0)) ||
    typeof proposal.providesNewInfo !== "boolean" ||
    (proposal.urgent !== undefined && typeof proposal.urgent !== "boolean") ||
    !Number.isFinite(state.energy) ||
    Object.values(state.pressures).some((value) => !Number.isFinite(value)) ||
    (state.lastTickMs !== undefined && !Number.isFinite(state.lastTickMs)) ||
    (state.lastSpokenAtMs !== undefined && !Number.isFinite(state.lastSpokenAtMs))
  ) {
    return {
      allowed: false,
      reasons: ["invalid pressure input"],
      pressure: 0,
      threshold: Object.hasOwn(DEFAULT_PRESSURE_THRESHOLDS, proposal.bucket)
        ? DEFAULT_PRESSURE_THRESHOLDS[proposal.bucket]
        : 1,
    };
  }
  const next = tickPressure(state, nowMs);
  const threshold = DEFAULT_PRESSURE_THRESHOLDS[proposal.bucket];
  const pressure = topicPressure(next, proposal.bucket, proposal.topic);
  const reasons: string[] = [];
  if (!proposal.urgent && options.quietHours && isWithinQuietHours(options.quietHours, nowMs))
    reasons.push("quiet_hours");
  if (!proposal.urgent && next.userBusy) reasons.push("user_busy");
  if (
    !proposal.urgent &&
    options.lastUserActivityMs !== undefined &&
    nowMs - options.lastUserActivityMs < USER_ACTIVITY_QUIET_MS
  )
    reasons.push("user_recently_active");
  if (
    (next.dismissals ?? []).some(
      (entry) =>
        entry.bucket === proposal.bucket &&
        (entry.contentKey === proposal.contentKey || entry.topic === proposal.topic)
    )
  )
    reasons.push("dismissed");
  if (
    (next.snoozes ?? []).some(
      (entry) =>
        entry.bucket === proposal.bucket && (entry.topic === null || entry.topic === proposal.topic)
    )
  )
    reasons.push("snoozed");

  if (pressure < threshold)
    reasons.push(`pressure ${pressure.toFixed(2)} below ${threshold.toFixed(2)}`);
  if (proposal.relevance < 0.64) reasons.push("proposal is not relevant enough");
  if (!proposal.providesNewInfo) reasons.push("adds no new information or action");
  if ((proposal.questionCount ?? 0) > 1) reasons.push("asks too many questions");
  if (
    !proposal.urgent &&
    next.lastSpokenAtMs !== undefined &&
    nowMs - next.lastSpokenAtMs < 45 * 60 * 1000
  ) {
    reasons.push("recently spoke");
  }
  if (next.energy < 0.25) reasons.push("initiative energy is low");
  if (
    next.contributions.some(
      (entry) => entry.contentKey === proposal.contentKey && nowMs - entry.spokenAtMs < 24 * HOUR
    )
  ) {
    reasons.push("same point was already made");
  }
  if (
    !proposal.urgent &&
    next.contributions.filter(
      (entry) => entry.bucket === proposal.bucket && nowMs - entry.spokenAtMs < 24 * HOUR
    ).length >= DAILY_CONTRIBUTION_CAP_PER_BUCKET[proposal.bucket]
  ) {
    reasons.push("daily_cap_reached");
  }

  return {
    allowed: reasons.length === 0,
    reasons: reasons.length > 0 ? reasons : ["pressure gate passed"],
    pressure,
    threshold,
  };
}

export function recordPressureContribution(
  state: PressureState,
  proposal: PressureProposal,
  nowMs = Date.now()
): PressureState {
  const next = tickPressure(state, nowMs);
  return {
    ...next,
    pressures: {
      ...next.pressures,
      [proposal.bucket]: clamp01(
        next.pressures[proposal.bucket] * (1 - RELEASE_FRACTION[proposal.bucket])
      ),
    },
    signals: next.signals.filter(
      (signal) => signal.bucket !== proposal.bucket || signal.topic !== proposal.topic
    ),
    contributions: [
      ...next.contributions,
      {
        topic: proposal.topic,
        bucket: proposal.bucket,
        contentKey: proposal.contentKey,
        spokenAtMs: nowMs,
      },
    ].slice(-80),
    lastSpokenAtMs: nowMs,
    energy: clamp01(next.energy - 0.25),
  };
}

function topicPressure(state: PressureState, bucket: PressureBucket, topic: string) {
  // Pressure is shared bucket urgency, not a budget divided among active topics.
  return state.signals.some((signal) => signal.bucket === bucket && signal.topic === topic)
    ? state.pressures[bucket]
    : 0;
}

function validSignal(signal: PressureSignal) {
  return (
    Object.hasOwn(DEFAULT_PRESSURE_THRESHOLDS, signal.bucket) &&
    typeof signal.key === "string" &&
    signal.key.trim().length > 0 &&
    typeof signal.topic === "string" &&
    signal.topic.trim().length > 0 &&
    Number.isFinite(signal.createdAtMs) &&
    (signal.weight === undefined || (Number.isFinite(signal.weight) && signal.weight > 0)) &&
    (signal.confidence === undefined ||
      (Number.isFinite(signal.confidence) &&
        signal.confidence >= 0.35 &&
        signal.confidence <= 1)) &&
    (signal.maxAgeMs === undefined || (Number.isFinite(signal.maxAgeMs) && signal.maxAgeMs >= 0))
  );
}

function liveSignal(signal: PressureSignal, nowMs: number) {
  return (
    validSignal(signal) &&
    signal.createdAtMs <= nowMs &&
    nowMs - signal.createdAtMs <= (signal.maxAgeMs ?? 24 * HOUR)
  );
}

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}
