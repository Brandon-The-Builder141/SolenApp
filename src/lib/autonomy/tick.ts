import {
  evaluatePressureProposal,
  ingestPressureSignal,
  recordPressureContribution,
  tickPressure,
  type QuietHours,
} from "./pressure";
import {
  adaptReminderSignals,
  adaptStalledConversationSignals,
  adaptRepeatedUnresolvedSignals,
  adaptIdleConnectionSignals,
  type AdaptedPressure,
} from "./signal-adapters";
import { loadPressureState, savePressureState, withAutonomyLock } from "./local-store";
import { loadAutonomyEvidence, type AutonomyEvidence } from "./evidence-store";
import { appendAutonomyLog, type AutonomyDeliveryLog } from "./observation-log";
import { generateProactiveMessage, type GenerateFn } from "./message-generator";
import { generateDreamThought } from "./dream-generator";
import { enqueueAutonomyMessage } from "./outbox";
import { appendDreamEntry } from "./dream-log";

const HOUR = 3_600_000;
// No fixed quiet-hours clock: presence is inferred from actual silence, not the time of day.
// Past this much silence, Solen infers you're asleep/away and dreams instead of trying to reach you.
const AWAY_AFTER_MS = 7 * HOUR;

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
    generateMessage?: GenerateFn;
    enqueueMessage?: typeof enqueueAutonomyMessage;
    appendDream?: typeof appendDreamEntry;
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
        ...adaptIdleConnectionSignals(evidence.reminders, evidence.messages, evidence.topics, nowMs),
      ];
      // Reconcile obsolete adapter signals: resolved or newly handled evidence must stop contributing.
      const keys = new Set(candidates.map((candidate) => candidate.signal.key));
      state = {
        ...state,
        signals: state.signals.filter(
          (signal) =>
            !/^(reminder|stalled|unresolved|connection):/.test(signal.key) || keys.has(signal.key)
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
          quietHours: options.quietHours,
          lastUserActivityMs: evidence.reminders.lastInteractionAtMs,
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
      stage = "generate_and_deliver";
      const lastUserActivityMs = evidence.reminders.lastInteractionAtMs;
      const isAway =
        lastUserActivityMs !== undefined && nowMs - lastUserActivityMs >= AWAY_AFTER_MS;
      const deliveryLogs: AutonomyDeliveryLog[] = [];
      for (const decision of decisions) {
        if (decision.event !== "autonomy.would_notify") continue;
        const candidate = byTopic.get(JSON.stringify([decision.bucket, decision.topic]));
        if (!candidate) continue;
        const recentUserMessages = evidence.messages
          .filter((message) => message.role === "user")
          .slice(-8)
          .map((message) => message.content);
        const context = {
          topic: decision.topic,
          bucket: decision.bucket,
          evidenceReason: decision.evidenceReason,
          recentUserMessages,
        };
        try {
          if (isAway) {
            const dream = await generateDreamThought(
              context,
              options.generateMessage ? { generate: options.generateMessage } : {}
            );
            if (dream) {
              state = recordPressureContribution(state, candidate.proposal, nowMs);
              await (options.appendDream ?? appendDreamEntry)({
                topic: decision.topic,
                bucket: decision.bucket,
                content: dream,
                createdAtMs: nowMs,
              });
              deliveryLogs.push({
                event: "autonomy.dreamed",
                observationOnly: false,
                timestampMs: nowMs,
                topic: decision.topic,
                bucket: decision.bucket,
                contentKey: decision.contentKey,
              });
            } else {
              deliveryLogs.push({
                event: "autonomy.generation_rejected",
                observationOnly: true,
                timestampMs: nowMs,
                topic: decision.topic,
                bucket: decision.bucket,
                contentKey: decision.contentKey,
                reason: "failed the dream quality filter twice",
              });
            }
            continue;
          }

          const content = await generateProactiveMessage(
            context,
            options.generateMessage ? { generate: options.generateMessage } : {}
          );
          if (content) {
            state = recordPressureContribution(state, candidate.proposal, nowMs);
            await (options.enqueueMessage ?? enqueueAutonomyMessage)({
              topic: decision.topic,
              bucket: decision.bucket,
              content,
              createdAtMs: nowMs,
            });
            deliveryLogs.push({
              event: "autonomy.delivered",
              observationOnly: false,
              timestampMs: nowMs,
              topic: decision.topic,
              bucket: decision.bucket,
              contentKey: decision.contentKey,
            });
          } else {
            deliveryLogs.push({
              event: "autonomy.generation_rejected",
              observationOnly: true,
              timestampMs: nowMs,
              topic: decision.topic,
              bucket: decision.bucket,
              contentKey: decision.contentKey,
              reason: "failed the proactive-message quality filter twice",
            });
          }
        } catch (genError) {
          deliveryLogs.push({
            event: "autonomy.generation_failed",
            observationOnly: true,
            timestampMs: nowMs,
            topic: decision.topic,
            bucket: decision.bucket,
            contentKey: decision.contentKey,
            reason: genError instanceof Error ? genError.message : "generation failed",
          });
        }
      }
      stage = "save_pressure_state";
      await savePressureState(state);
      stage = "persist_observation_log";
      await appendAutonomyLog([
        ...decisions,
        ...deliveryLogs,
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
      const delivered = deliveryLogs.filter((entry) => entry.event === "autonomy.delivered").length;
      const dreamed = deliveryLogs.filter((entry) => entry.event === "autonomy.dreamed").length;
      return {
        observationOnly: delivered === 0 && dreamed === 0,
        candidates: candidates.length,
        decisions,
        delivered,
        dreamed,
      };
    });
  } catch (cause) {
    throw Object.assign(new Error("Autonomy observation failed", { cause }), { stage });
  }
}
