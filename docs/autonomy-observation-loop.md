# Autonomy loop

Electron calls POST /api/autonomy/tick immediately on startup and every three
minutes (`pollAutonomy`). Quit clears the timer. The endpoint reads evidence,
ingests all three adapters' candidates, evaluates one candidate per bucket/topic
(highest adapter relevance), and saves state.

When a candidate's gate passes (`autonomy.would_notify`), the tick now attempts
delivery: `lib/autonomy/message-generator.ts` asks the local model for a short,
first-person, topic-grounded message, then runs it through
`filterProactiveMessage` — reject empty/too-short/too-long, no first-person
voice, third-person self-reference ("Solen thinks..."), a generic-opener
denylist ("just checking in", "hope you're doing well", ...), or no lexical
overlap with the topic or recent user messages. A rejected first attempt is
retried once with the rejection reason fed back into the prompt; a second
rejection gives up for this tick (logged as `autonomy.generation_rejected`,
pressure is left untouched so it can try again next tick). A generation error
is logged as `autonomy.generation_failed` and likewise does not consume
pressure. Only a message that clears the filter is queued
(`lib/autonomy/outbox.ts`, `.solen/autonomy-outbox.json`) and discharges
pressure via `recordPressureContribution` — logged as `autonomy.delivered`.

`chat-view.tsx` also ticks the loop itself: it calls `POST /api/autonomy/tick`
on mount and every 3 minutes, the same cadence Electron uses, so autonomy works
with the web app alone and no desktop wrapper running. `withAutonomyLock` makes
Electron and the web app ticking concurrently safe (one waits for the other; no
double delivery), so nothing changes if both happen to be open. Independently,
it polls `POST /api/autonomy/notifications` every 30 seconds to drain the
outbox and inject delivered messages into the chat as Solen's own turn, with an
`autonomy_proactive_message` tool receipt — this drain interval is decoupled
from the tick interval so a message queued by Electron still surfaces quickly.

All decision logging described below is unchanged. Delivery adds new JSONL
events (`autonomy.delivered`, `autonomy.generation_rejected`,
`autonomy.generation_failed`) on top of `autonomy.would_notify` /
`autonomy.suppressed`. Allowed proposals whose message failed generation can
log `would_notify` again on later ticks: no delivery occurred for that attempt.

Records contain event (`autonomy.would_notify` or `autonomy.suppressed`),
observationOnly, timestampMs, topic, bucket, contentKey, pressure, threshold,
reasons, sourceIds and evidenceReason. These logs contain topic labels; they are
local diagnostic data. The JSONL file survives server restarts independently of console redirection.
Successful tick summaries and stage-specific failures are also persisted.

There is no fixed quiet-hours clock. `evaluatePressureProposal`'s `quietHours`
option still exists and is fully tested, but `runAutonomyTick` no longer
supplies a default — presence is inferred from actual silence
(`lastUserActivityMs`), never the time of day. Missing userBusy defaults to
false. The engine's own rules, thresholds and signatures are otherwise
unchanged.

## Away and dreaming

Past `AWAY_AFTER_MS` (7 hours) of no recorded user activity, the tick treats
the user as asleep or away and stops trying to reach them directly. A
proposal that clears the pressure gate during this window is diverted to
`lib/autonomy/dream-generator.ts` instead of `message-generator.ts`: a
private, first-person reflection with a looser filter (`filterDreamThought`
only rejects too-short/too-long text and third-person self-reference — no
generic-opener denylist, no required topic overlap, since it is never sent to
the user directly). A dream that passes is appended to
`lib/autonomy/dream-log.ts` (`.solen/autonomy-dreams.json`) and discharges
pressure via `recordPressureContribution`, logged as `autonomy.dreamed`. A
dream that fails the filter twice or errors logs
`autonomy.generation_rejected` / `autonomy.generation_failed` exactly like the
awake path, and pressure is left untouched to retry next tick. Undefined
`lastUserActivityMs` (no interaction history at all) is never treated as
away — there is no baseline to infer absence from.

Every real chat turn (`/api/assistant/route.ts`) calls
`takeUnsurfacedDreamsForChat` before generating a reply: up to two
never-surfaced dreams are folded into the memory context as "private thought
while you were away," then marked surfaced so they are not repeated. This is
how a dream can come up naturally in conversation without being a forced,
separate message. Independently, `GET /api/autonomy/dreams` lists the full
history (read-only, never mutates) for the Dreams section under the Memory
tab (`components/memory/dream-log.tsx`) — a dream already mentioned in chat
still shows there, tagged "Mentioned."

A fifth pressure bucket, `connection`, covers casual outreach that isn't tied
to a problem: a check-in, a passing idea, or a tip. `adaptIdleConnectionSignals`
(`lib/autonomy/signal-adapters.ts`) proposes one after just a couple hours of
no user activity, and only when there is a real recurring topic to ground it
in — nothing fires from idle time alone. Its signal expires after 24 hours
(vs. 7 days for the other adapters), so it naturally re-arms rather than
needing a bespoke schedule. Its own daily cap is 4 (vs. 2 for the
problem-driven buckets), deliberately higher: this bucket is meant to be able
to speak up more than once across a quiet stretch. Actual pacing beyond the
2-hour eligibility window comes from the shared 45-minute "recently spoke"
cooldown and the message-quality filter, not from a long idle requirement.
This is the only bucket meant to fire without something being wrong, and its
thresholds are deliberately looser than the others — tune the cap or the idle
window in `signal-adapters.ts`/`pressure.ts` directly if it's still too quiet
or too chatty.

Chat messages are checked against `detectAutonomyReflexIntent`
(`lib/autonomy/reflex-intent.ts`) before anything reaches a model: unambiguous
phrasing ("I'm busy", "I'm free now", "stop bugging me", "leave me alone for
30 minutes") applies `setUserBusy`/`snoozePressureTopic` directly under the
same pressure-tick lock the tick uses, and replies without a provider call.
Snoozing applies to every bucket; there is no per-bucket chat command yet.

Each tick also passes the chat journal's `lastInteractionAtMs` as
`lastUserActivityMs`, suppressing non-urgent proposals for 30 minutes after the
user's last message (`user_recently_active`), and each bucket independently caps
at 2 contributions per rolling 24 hours (`daily_cap_reached`), both bypassed only
by `urgent` proposals.

## Files and data

- `.solen/pressure-state.json`: validated PressureState, no serialization wrapper.
- `.solen/autonomy-chat.json`: newly observed user requests with server timestamps,
  source IDs, conversation IDs, and last interaction timestamp. No backfill.
- Topics are extracted from repeated significant user terms, with no fixed project list.
  The old `.solen/autonomy-topics.json` override is no longer consumed.
- `.solen/autonomy-log.jsonl`: append-only decisions and tick diagnostics.
  See `autonomy-topics-and-logs.md` for extraction tradeoffs and failure investigation.

SOLEN_AUTONOMY_STORE_DIR relocates these files. Schedules and notification queue
are read using SOLEN_SCHEDULE_STORE_DIR, with the existing .solen default.
All active schedules (up to the store's 250-item bound) are considered; notification
reads never drain or mark them read. Missing chat history returns empty evidence.
The existing browser history lacks timestamps; observations begin with new requests.
An explicit conversationId is retained; absent that, observation sessions split
after 30 minutes of inactivity. This is an observational grouping, not a UI thread.
Only user requests count as interaction in this pass, not app focus or queue reads.
The journal retains at most 10,000 entries from 90 days. It records no assistant replies.

Each tick recomputes candidates; adapter-owned signals no longer backed by current
evidence are removed before evaluation. External signals with no adapter proposal
are not evaluated: metadata is never fabricated. Adapter-provided proposal fields
remain unchanged; repeated evidence keys do not accumulate pressure on each poll.

## Persistence and concurrency

State is plain JSON: arrays, objects, strings, booleans, finite numbers. Times are
epoch milliseconds, not Date objects. Optional undefined fields are omitted.
NaN/Infinity are rejected before writing, avoiding JSON's conversion to null.
No Sets or Maps are persisted. Missing state initializes defaults; corrupt or
invalid state fails the tick and is not overwritten, preserving suppression history.

Writes use same-directory temporary files plus atomic rename. An exclusive lock
directory covers each read-modify-write transaction, including cross-process ticks.
Contention waits at most five seconds; a crash may leave a lock directory behind.
After verifying no writer is running, remove only the affected pressure-tick.lock
or chat-observation.lock directory to recover. Locks are not stolen automatically.

New chat observation failures are logged but do not prevent normal chat. Nothing
is displayed or sent to the user by this loop; existing reminders remain separate.
