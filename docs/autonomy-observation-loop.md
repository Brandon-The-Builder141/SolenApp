# Observation-only autonomy loop

Electron calls POST /api/autonomy/tick immediately on startup and every three
minutes (`pollAutonomy`). Quit clears the timer. The endpoint reads evidence,
ingests all three adapters' candidates, evaluates one candidate per bucket/topic
(highest adapter relevance), saves state, and appends JSON lines to the persistent
`.solen/autonomy-log.jsonl` plus the Next.js server console. No LLM, notification, chat injection, or contribution recording
occurs. Allowed proposals can log again on later ticks: no delivery has occurred.

Records contain event (`autonomy.would_notify` or `autonomy.suppressed`),
observationOnly, timestampMs, topic, bucket, contentKey, pressure, threshold,
reasons, sourceIds and evidenceReason. These logs contain topic labels; they are
local diagnostic data. The JSONL file survives server restarts independently of console redirection.
Successful tick summaries and stage-specific failures are also persisted.

Default quiet hours are 23:00-07:00 in the server host's local timezone. Missing
userBusy defaults to false. A future settings endpoint should acquire the same
pressure-tick lock, load state, apply setUserBusy, and save it. The engine's own
rules, thresholds and signatures are unchanged.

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
