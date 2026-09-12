# Open-ended observation topics and durable logs

## Choice and tradeoffs

Use deterministic recurring lexical anchors, not an Ollama extraction call or predefined project list.
This is a deliberately rough keyword extractor, not full noun-phrase parsing or semantic clustering.
No model latency, paid calls, hallucinated labels, or GPU contention with chat. Every label can be
traced to user text. A fixed stop-word list removes grammar and generic conversational/work words;
it does not define which subject matter is eligible.

`extractConversationTopics(messages, nowMs?)` lowercases words, normalizes simple plurals, and
groups identical significant terms across distinct messages. The canonical term is the label and
the observed forms are matching keywords. "Lottery thing" and "lottery platform" share "lottery".
Labels do not depend on whichever phrasing is most recent, and rebuilding from the persisted journal
after a restart produces the same labels. This replaces the old fixed topic-file fallback entirely.

A term must occur in at least two distinct user messages within 90 days before promotion. A single
mention remains in the journal but cannot itself become a pressure topic. Duplicate message IDs,
future timestamps, assistant statements, URLs and fenced code are excluded. At most 100 topics are
selected by distinct-message frequency, then label. Existing adapter gates still require three
conversations for unresolved concern, or three timed work mentions and unusually long silence for
stalled planning. Recognition is not permission to notify.

Limitations: English/ASCII lexical extraction; no synonym or pronoun resolution; "lottery" and
"raffle" do not merge; polysemous words can merge unrelated contexts; a multiword name can produce
several lexical topics. Generic terms can still slip through. The 90-day window/top-100 cap can
retire older or infrequent anchors. Topic IDs are stable lexical labels, not permanent project IDs.
Review observation results before adding semantic merging or a local LLM extractor. Do not infer
unmentioned facts from these labels. The existing pressure engine and its coefficients are unchanged.

## Durable history

`appendAutonomyLog(entries)` appends JSONL to `.solen/autonomy-log.jsonl` (or the autonomy storage
override). `readAutonomyLog()` reads it without in-memory state. Each successful tick records all
would_notify/suppressed decisions plus a tick_completed count record, even if zero candidates.
The decision schema retains timestamps, topics, source IDs, scores, thresholds and reasons.
No delivery or contribution is recorded. Console output remains for development convenience.

A separate cross-process directory lock serializes append batches. Log failure fails the tick;
the state may already have been saved, but no user message was delivered. Logs are not rotated or
truncated on startup. This is restart-persistent, not an fsync-backed transactional audit system:
power loss during append can leave a partial line. The reader fails explicitly on malformed lines;
do not silently discard history. Retention/rotation is a future step. The local log is gitignored
because topics can contain personal data.

## Failed-check investigation

The retained desktop line only says HTTP 503. The old endpoint caught every exception and logged
only autonomy.tick_failed, without cause or timestamp; stdout was subsequently overwritten by a
server restart. Therefore its exact historical root cause is unrecoverable. Startup interruption
is plausible, not proven. Later successful checks show it did not permanently stop the interval.

The Electron poll resets its busy guard in finally and retries every three minutes. Repeatable
failure sources include invalid JSON, validation failure, filesystem permissions, and abandoned
directory locks (locks wait five seconds but are not automatically stolen). The reminder queue is
also read from a file that its writer updates non-atomically, so a read during a write could recur.
Do not classify the original 503 as definitely harmless or fixed based only on later successes.

Failures now persist timestamp, stage, error class, and OS error code. Raw exception messages are
excluded because JSON parsing errors can quote private journal contents. If logging itself fails,
a timestamped autonomy.log_failed console event remains as a last resort. The stages distinguish
lock acquisition, evidence loading, state loading, evaluation, state saving and log persistence.
Persistent errors still require repair; this change makes them diagnosable, not self-healing.
