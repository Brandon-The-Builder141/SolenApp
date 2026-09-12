import {
  evaluatePressureProposal,
  ingestPressureSignal,
  tickPressure,
  type QuietHours,
} from "./pressure";
import {
  adaptReminderSignals,
  adaptStalledConversationSignals,
  adaptRepeatedUnresolvedSignals,
  type AdaptedPressure,
} from "./signal-adapters";
import { loadPressureState, savePressureState, withAutonomyLock } from "./local-store";
import { loadAutonomyEvidence, type AutonomyEvidence } from "./evidence-store";
import { appendAutonomyLog } from "./observation-log";

export const DEFAULT_AUTONOMY_QUIET_HOURS: QuietHours = { startHour: 23, endHour: 7 };
export interface AutonomyDecisionLog {
  event: "autonomy.would_notify" | "autonomy.suppressed";
  observationOnly: true;
  timestampMs: number;
  topic: string;
  bucket: string;
  contentKey: string;
  pressure: number;
  threshold: number;
  reasons: string[];
  sourceIds: string[];
  evidenceReason: string;
}

export async function runAutonomyTick(
  options: {
    nowMs?: number;
    quietHours?: QuietHours;
    loadEvidence?: () => Promise<AutonomyEvidence>;
    log?: (entry: AutonomyDecisionLog) => void;
  } = {}
) {
  let stage = "acquire_pressure_lock";
  try {
    return await withAutonomyLock("pressure-tick", async () => {
      const nowMs = options.nowMs ?? Date.now();
      stage = "load_evidence";
      const evidence = await (options.loadEvidence ?? loadAutonomyEvidence)();
      stage = "load_pressure_state";
      let state = await loadPressureState();
      stage = "evaluate_evidence";
      const candidates = [
        ...adaptReminderSignals(evidence.reminders, nowMs),
        ...adaptStalledConversationSignals(evidence.messages, evidence.topics, nowMs),
        ...adaptRepeatedUnresolvedSignals(evidence.messages, evidence.topics, nowMs),
      ];
      // Reconcile obsolete adapter signals: resolved or newly handled evidence must stop contributing.
      const keys = new Set(candidates.map((candidate) => candidate.signal.key));
      state = {
        ...state,
        signals: state.signals.filter(
          (signal) => !/^(reminder|stalled|unresolved):/.test(signal.key) || keys.has(signal.key)
        ),
      };
      state = tickPressure(state, nowMs);
      for (const candidate of candidates)
        state = ingestPressureSignal(state, candidate.signal, nowMs);
      state = tickPressure(state, nowMs);
      const liveKeys = new Set(state.signals.map((signal) => signal.key));
      const byTopic = new Map<string, AdaptedPressure>();
      for (const candidate of candidates) {
        if (!liveKeys.has(candidate.signal.key)) continue;
        const group = JSON.stringify([candidate.proposal.bucket, candidate.proposal.topic]);
        const previous = byTopic.get(group);
        if (!previous || candidate.proposal.relevance > previous.proposal.relevance)
          byTopic.set(group, candidate);
      }
      const decisions: AutonomyDecisionLog[] = [...byTopic.values()].map((candidate) => {
        const decision = evaluatePressureProposal(state, candidate.proposal, nowMs, {
          quietHours: options.quietHours ?? DEFAULT_AUTONOMY_QUIET_HOURS,
        });
        return {
          event: decision.allowed ? "autonomy.would_notify" : "autonomy.suppressed",
          observationOnly: true,
          timestampMs: nowMs,
          topic: candidate.proposal.topic,
          bucket: candidate.proposal.bucket,
          contentKey: candidate.proposal.contentKey,
          pressure: decision.pressure,
          threshold: decision.threshold,
          reasons: decision.reasons,
          sourceIds: candidate.evidence.sourceIds,
          evidenceReason: candidate.evidence.reason,
        };
      });
      stage = "save_pressure_state";
      await savePressureState(state);
      stage = "persist_observation_log";
      await appendAutonomyLog([
        ...decisions,
        {
          event: "autonomy.tick_completed",
          observationOnly: true,
          timestampMs: nowMs,
          candidates: candidates.length,
          decisions: decisions.length,
        },
      ]);
      for (const decision of decisions)
        (options.log ?? ((entry) => console.log(JSON.stringify(entry))))(decision);
      return { observationOnly: true, candidates: candidates.length, decisions };
    });
  } catch (cause) {
    throw Object.assign(new Error("Autonomy observation failed", { cause }), { stage });
  }
}
