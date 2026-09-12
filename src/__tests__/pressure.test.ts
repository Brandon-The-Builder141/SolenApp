import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createPressureState,
  evaluatePressureProposal,
  ingestPressureSignal,
  recordPressureContribution,
  tickPressure,
  isWithinQuietHours,
  recordPressureDismissal,
  snoozePressureTopic,
  setUserBusy,
  type PressureSignal,
} from "@/lib/autonomy/pressure";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(2000);
});
afterEach(() => vi.useRealTimers());

const proposal = {
  bucket: "planning" as const,
  topic: "planner",
  relevance: 0.9,
  providesNewInfo: true,
  contentKey: "plan",
};
const signal: PressureSignal = {
  key: "plan",
  bucket: "planning",
  topic: "planner",
  weight: 4,
  createdAtMs: 2000,
};

describe("pressure correctness", () => {
  it("expires residual pressure and denies topics without live evidence", () => {
    const state = ingestPressureSignal(createPressureState(), { ...signal, maxAgeMs: 100 }, 2000);
    expect(evaluatePressureProposal(state, proposal, 2000).allowed).toBe(true);
    expect(
      evaluatePressureProposal(state, { ...proposal, topic: "new-topic" }, 2000).pressure
    ).toBe(0);
    const expired = tickPressure(state, 2101);
    expect(expired.pressures.planning).toBe(0);
    expect(expired.signals).toEqual([]);
    expect(evaluatePressureProposal(state, proposal, 2101).allowed).toBe(false);
    expect(evaluatePressureProposal(state, { ...proposal, topic: "new-topic" }, 2101).allowed).toBe(
      false
    );
  });

  it("shares urgency across concurrent topics and preserves other buckets on contribution", () => {
    let state = ingestPressureSignal(createPressureState(), { ...signal, weight: 2 }, 2000);
    state = ingestPressureSignal(
      state,
      { ...signal, key: "other", topic: "other", weight: 2 },
      2000
    );
    state = ingestPressureSignal(state, { ...signal, key: "concern", bucket: "concern" }, 2000);
    expect(evaluatePressureProposal(state, proposal, 2000).allowed).toBe(true);
    expect(evaluatePressureProposal(state, { ...proposal, topic: "other" }, 2000).allowed).toBe(
      true
    );
    const next = recordPressureContribution(state, proposal, 2000);
    expect(next.signals.map((item) => item.key)).toEqual(["other", "concern"]);
    expect(next.pressures.concern).toBe(state.pressures.concern);
    expect(
      evaluatePressureProposal(next, { ...proposal, urgent: true, contentKey: "fresh" }, 2000)
        .pressure
    ).toBe(0);
  });

  it("allows urgent proposals to bypass only the cooldown", () => {
    const state = {
      ...ingestPressureSignal(createPressureState(), signal, 2000),
      lastSpokenAtMs: 0,
    };
    expect(evaluatePressureProposal(state, proposal, 2000).reasons).toContain("recently spoke");
    expect(evaluatePressureProposal(state, { ...proposal, urgent: true }, 2000).allowed).toBe(true);
    expect(
      evaluatePressureProposal(state, { ...proposal, urgent: true, providesNewInfo: false }, 2000)
        .allowed
    ).toBe(false);
  });

  it("rejects negative and zero weights without changing state", () => {
    const state = ingestPressureSignal(createPressureState(), signal, 2000);
    for (const weight of [-1, 0])
      expect(ingestPressureSignal(state, { ...signal, key: "bad", weight }, 2000)).toBe(state);
  });

  it.each([NaN, Infinity, -Infinity])("rejects non-finite numeric input %s", (value) => {
    const state = ingestPressureSignal(createPressureState(), signal, 2000);
    for (const field of ["weight", "confidence", "createdAtMs", "maxAgeMs"] as const) {
      expect(ingestPressureSignal(state, { ...signal, key: "bad", [field]: value }, 2000)).toBe(
        state
      );
    }
    for (const field of ["relevance", "questionCount"] as const) {
      const decision = evaluatePressureProposal(state, { ...proposal, [field]: value }, 2000);
      expect(decision.allowed).toBe(false);
      expect(decision.reasons).toContain("invalid pressure input");
      expect(Number.isFinite(decision.pressure)).toBe(true);
    }
  });

  it("rejects malformed proposal fields and poisoned state", () => {
    const state = ingestPressureSignal(createPressureState(), signal, 2000);
    expect(evaluatePressureProposal(state, { ...proposal, questionCount: -1 }, 2000).allowed).toBe(
      false
    );
    expect(evaluatePressureProposal(state, { ...proposal, questionCount: 0.5 }, 2000).allowed).toBe(
      false
    );
    expect(evaluatePressureProposal({ ...state, energy: NaN }, proposal, 2000).allowed).toBe(false);
    expect(
      evaluatePressureProposal(
        { ...state, pressures: { ...state.pressures, planning: NaN } },
        proposal,
        2000
      ).allowed
    ).toBe(false);
  });

  it("defers non-urgent proposals during quiet hours but permits urgent ones", () => {
    const now = new Date(2026, 8, 6, 23).getTime();
    const state = ingestPressureSignal(createPressureState(), { ...signal, createdAtMs: now }, now);
    const options = { quietHours: { startHour: 22, endHour: 7 } };
    expect(evaluatePressureProposal(state, proposal, now, options).reasons).toContain(
      "quiet_hours"
    );
    expect(
      evaluatePressureProposal(state, { ...proposal, urgent: true }, now, options).allowed
    ).toBe(true);
    expect(evaluatePressureProposal(state, proposal, now).allowed).toBe(true);
  });

  it("handles local overnight and daytime boundaries, including disabled equal hours", () => {
    const local = (hour: number) => new Date(2026, 8, 6, hour).getTime();
    for (const [hour, expected] of [
      [21, false],
      [22, true],
      [0, true],
      [6, true],
      [7, false],
    ] as const) {
      expect(isWithinQuietHours({ startHour: 22, endHour: 7 }, local(hour))).toBe(expected);
    }
    expect(isWithinQuietHours({ startHour: 9, endHour: 17 }, local(9))).toBe(true);
    expect(isWithinQuietHours({ startHour: 9, endHour: 17 }, local(17))).toBe(false);
    expect(isWithinQuietHours({ startHour: 7, endHour: 7 }, local(7))).toBe(false);
  });

  it("suppresses dismissed content or topic for 72 hours without consuming energy", () => {
    const original = ingestPressureSignal(createPressureState(), signal, 2000);
    const dismissed = recordPressureDismissal(original, proposal, 2000);
    expect(dismissed.energy).toBe(original.energy);
    expect(dismissed.contributions).toEqual(original.contributions);
    expect(dismissed.lastSpokenAtMs).toBeUndefined();
    expect(
      evaluatePressureProposal(dismissed, { ...proposal, urgent: true }, 2000).reasons
    ).toContain("dismissed");
    expect(
      evaluatePressureProposal(dismissed, { ...proposal, contentKey: "reworded" }, 2000).reasons
    ).toContain("dismissed");
    expect(
      evaluatePressureProposal(dismissed, { ...proposal, topic: "other" }, 2000).reasons
    ).toContain("dismissed");
    const expiry = 2000 + 72 * 3600000;
    const fresh = ingestPressureSignal(
      dismissed,
      { ...signal, key: "fresh", createdAtMs: expiry - 1 },
      expiry - 1
    );
    expect(evaluatePressureProposal(fresh, proposal, expiry - 1).reasons).toContain("dismissed");
    expect(evaluatePressureProposal(fresh, proposal, expiry).allowed).toBe(true);
    expect(tickPressure(fresh, expiry).dismissals).toEqual([]);
  });

  it("supports a configurable dismissal window", () => {
    const state = recordPressureDismissal(
      ingestPressureSignal(createPressureState(), signal, 2000),
      proposal,
      2000,
      1000
    );
    expect(evaluatePressureProposal(state, proposal, 2999).reasons).toContain("dismissed");
    expect(evaluatePressureProposal(state, proposal, 3000).allowed).toBe(true);
  });

  it("snoozes only the selected topic and bucket, including urgent proposals", () => {
    let state = ingestPressureSignal(createPressureState(), signal, 2000);
    state = ingestPressureSignal(state, { ...signal, key: "other", topic: "other" }, 2000);
    state = ingestPressureSignal(state, { ...signal, key: "concern", bucket: "concern" }, 2000);
    state = snoozePressureTopic(state, "planning", "planner", 1000, 2000);
    expect(evaluatePressureProposal(state, { ...proposal, urgent: true }, 2000).reasons).toContain(
      "snoozed"
    );
    expect(evaluatePressureProposal(state, { ...proposal, topic: "other" }, 2000).allowed).toBe(
      true
    );
    expect(evaluatePressureProposal(state, { ...proposal, bucket: "concern" }, 2000).allowed).toBe(
      true
    );
    expect(evaluatePressureProposal(state, proposal, 3000).allowed).toBe(true);
    state = snoozePressureTopic(state, "planning", null, 1000, 2000);
    expect(
      evaluatePressureProposal(state, { ...proposal, topic: "other" }, 2000).reasons
    ).toContain("snoozed");
    expect(evaluatePressureProposal(state, { ...proposal, bucket: "concern" }, 2000).allowed).toBe(
      true
    );
  });

  it("blocks while busy and unblocks when cleared, with an urgent exception", () => {
    const original = ingestPressureSignal(createPressureState(), signal, 2000);
    const busy = setUserBusy(original, true, 2000);
    expect(evaluatePressureProposal(busy, proposal, 2000).reasons).toContain("user_busy");
    expect(evaluatePressureProposal(busy, { ...proposal, urgent: true }, 2000).allowed).toBe(true);
    expect(evaluatePressureProposal(setUserBusy(busy, false, 2000), proposal, 2000).allowed).toBe(
      true
    );
    expect(original.userBusy).toBeUndefined();
  });

  it("blocks non-urgent proposals for 30 minutes after user activity, with an urgent exception", () => {
    const state = ingestPressureSignal(createPressureState(), signal, 2000);
    const options = { lastUserActivityMs: 2000 };
    expect(evaluatePressureProposal(state, proposal, 2000, options).reasons).toContain(
      "user_recently_active"
    );
    expect(
      evaluatePressureProposal(state, { ...proposal, urgent: true }, 2000, options).allowed
    ).toBe(true);
    const after = 2000 + 30 * 60000;
    expect(evaluatePressureProposal(state, proposal, after, options).allowed).toBe(true);
  });

  it("caps contributions per bucket at 2 per rolling 24 hours, with an urgent exception", () => {
    let state = ingestPressureSignal(createPressureState(), signal, 2000);
    state = recordPressureContribution(state, { ...proposal, contentKey: "first" }, 2000);
    state = ingestPressureSignal(state, { ...signal, key: "plan-2" }, 3000);
    state = recordPressureContribution(state, { ...proposal, contentKey: "second" }, 3000);
    state = ingestPressureSignal(state, { ...signal, key: "plan-3" }, 4000);

    const decision = evaluatePressureProposal(state, { ...proposal, contentKey: "third" }, 4000);
    expect(decision.reasons).toContain("daily_cap_reached");
    expect(
      evaluatePressureProposal(state, { ...proposal, contentKey: "third", urgent: true }, 4000)
        .allowed
    ).toBe(true);

    const tomorrow = 4000 + 24 * 3600000;
    expect(
      evaluatePressureProposal(state, { ...proposal, contentKey: "third" }, tomorrow).reasons
    ).not.toContain("daily_cap_reached");
  });

  it("caps the casual connection bucket at 4 per day, more room than problem-driven buckets", () => {
    const connectionProposal = { ...proposal, bucket: "connection" as const };
    let state = createPressureState();
    for (let i = 0; i < 4; i += 1) {
      state = ingestPressureSignal(
        state,
        { ...signal, bucket: "connection", key: `connect-${i}` },
        1000 * i
      );
      state = recordPressureContribution(
        state,
        { ...connectionProposal, contentKey: `contribution-${i}` },
        1000 * i
      );
    }
    state = ingestPressureSignal(state, { ...signal, bucket: "connection", key: "connect-5" }, 4000);

    expect(
      evaluatePressureProposal(state, { ...connectionProposal, contentKey: "fifth" }, 4000).reasons
    ).toContain("daily_cap_reached");
  });

  it("validates new configurations and durations", () => {
    const state = createPressureState();
    expect(() => isWithinQuietHours({ startHour: NaN, endHour: 7 }, 2000)).toThrow(RangeError);
    expect(
      evaluatePressureProposal(state, proposal, 2000, { quietHours: { startHour: 24, endHour: 7 } })
        .allowed
    ).toBe(false);
    expect(
      evaluatePressureProposal(state, proposal, 2000, { lastUserActivityMs: NaN }).allowed
    ).toBe(false);
    expect(() => snoozePressureTopic(state, "planning", null, -1, 2000)).toThrow(RangeError);
    expect(() => recordPressureDismissal(state, proposal, 2000, Infinity)).toThrow(RangeError);
    expect(() => setUserBusy(state, true, NaN)).toThrow(RangeError);
  });
});

describe("pressure gate", () => {
  it("blocks weak proactive proposals", () => {
    const state = createPressureState();

    const decision = evaluatePressureProposal(
      state,
      {
        bucket: "follow_up",
        topic: "planner",
        relevance: 0.9,
        providesNewInfo: true,
        contentKey: "planner-nudge",
      },
      1_000
    );

    expect(decision.allowed).toBe(false);
    expect(decision.reasons[0]).toContain("below");
  });

  it("allows a relevant proposal after enough pressure is earned", () => {
    let state = createPressureState();
    state = ingestPressureSignal(state, {
      key: "missed-plan-1",
      bucket: "planning",
      topic: "planner",
      weight: 1.8,
      confidence: 1,
      createdAtMs: 1_000,
    });
    state = ingestPressureSignal(state, {
      key: "missed-plan-2",
      bucket: "planning",
      topic: "planner",
      weight: 1.7,
      confidence: 1,
      createdAtMs: 1_500,
    });
    state = ingestPressureSignal(state, {
      key: "missed-plan-3",
      bucket: "planning",
      topic: "planner",
      weight: 1.5,
      confidence: 1,
      createdAtMs: 2_000,
    });

    const decision = evaluatePressureProposal(
      state,
      {
        bucket: "planning",
        topic: "planner",
        relevance: 0.9,
        providesNewInfo: true,
        contentKey: "planner-nudge",
      },
      2_000
    );

    expect(decision.allowed).toBe(true);
  });

  it("discharges pressure and blocks repeated content after Solen speaks", () => {
    let state = createPressureState();
    state = ingestPressureSignal(state, {
      key: "checkin",
      bucket: "concern",
      topic: "stress",
      weight: 4,
      confidence: 1,
      createdAtMs: 1_000,
    });

    const proposal = {
      bucket: "concern" as const,
      topic: "stress",
      relevance: 0.9,
      providesNewInfo: true,
      contentKey: "stress-checkin",
    };
    state = recordPressureContribution(state, proposal, 2_000);

    const decision = evaluatePressureProposal(state, proposal, 3_000);

    expect(decision.allowed).toBe(false);
    expect(decision.reasons).toContain("recently spoke");
    expect(decision.reasons).toContain("same point was already made");
  });
});
