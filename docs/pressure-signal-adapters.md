# Pressure signal adapters

All adapters are pure, require an explicit `nowMs`, and return `AdaptedPressure[]`:
paired signal/proposal objects plus source IDs and an explanation. They do not
read storage, run an LLM, send notifications, or modify the engine. Output is a
candidate, not proof that the engine will allow an interruption. No adapter marks urgency.

## Reminder evidence

Accepts actual LocalScheduleItem and ScheduleNotification shapes plus a genuine
last-interaction timestamp and optional handled occurrence IDs. An active occurrence
must be at least one hour overdue. A fired occurrence needs a 30-minute grace
period and known absence of interaction since firing. Unknown interaction history
does not count as absence. Queue readAtMs is ignored: draining is not engagement.
Fired evidence overrides the same pending occurrence. Cancelled pending items are ignored.
The notification ID retains the original due timestamp after recurrence rolls forward.

Severity = min(1, hours overdue / 24). Confidence = .55 + .35 * severity,
relevance = .65 + .25 * severity, weight = 1 + 3 * severity. Confidence is confidence
that a follow-up is warranted by timing, not that the actual task remains undone.
Topic is normalized reminder title; key/contentKey identify the schedule occurrence.
Eligibility older than seven days is ignored. IDs in handledOccurrenceIds suppress it.

## Stalled work

Uses explicit TopicKeywords supplied by the caller, phrase-boundary matching, and
timestamped user messages. It requires three mentions, a work/project/blocker cue,
and at least two gaps of one hour or more. The median inter-mention gap estimates
pace. Trigger = max(48 hours, 3 * median gap). This is planning pressure because
the evidence concerns stalled work, not emotional distress or generic attention.

Confidence = .45 + .20 * min(1, usable gaps / 5) + .15 * min(1, silence/trigger - 1).
Relevance = .65 + .20 * min(1, silence/trigger - 1); weight = 2 + that same ratio term.
More observations strengthen the cadence estimate; a larger unusual pause strengthens
timeliness. Key/contentKey identify topic plus latest mention, so polling is stable.
The eligibility timestamp is fixed; polls do not indefinitely refresh evidence.

## Repeated unresolved work

Requires three distinct conversation IDs, a work cue, and a mention in the last
seven days. An explicit resolution resets the episode; new conversations must
build evidence again. Only user statements count. Completion must appear in the
same sentence as the topic, without negation, conditional, or prospective wording.
This remains a conservative keyword heuristic, not semantic understanding.

Confidence = .60 + .25 * min(1, (conversation count - 3)/4).
Relevance = .65 + .20 * (1 - age of latest mention / 7 days).
Weight = 2 + 2 * the recurrence term. Key/contentKey identify topic plus first
mention of the unresolved episode: additional mentions do not evade duplicate suppression.

## Data and limitations

Conversation adapters accept ConversationEvidence with id, conversationId, role,
content, and createdAtMs; topic catalogs should use known project names or concrete
labels, not generic words such as "work". Inspect at most the supplied last 90 days,
sort by time, and deduplicate IDs. Absence of resolution means absence in supplied
history only. Sarcasm, pronoun-only resolution, synonyms, and mixed clauses remain
limitations. A caller should not fabricate timestamps or conversation IDs: local
AssistantMessage snapshots currently lack those fields. Persisted raw messages
can provide richer metadata, but no mapping or caller is implemented here.

Stable signal keys deliberately prevent repeated polls from accumulating pressure.
Increasing confidence at a later poll does not update an already-ingested key;
engine deduplication remains unchanged. Candidates carry providesNewInfo=true for
their identified evidence episode; engine contribution/dismissal gates decide reuse.

## Proposed fourth adapter: raw memory writes (not implemented)

Accept committed memory-change events containing a stable event ID, memory ID,
revision, timestamp, saved/review status, category, source-message IDs, and old/new
values. Consider only approved/saved changes that introduce a concrete commitment
or conflict with an existing saved commitment. Ignore pending/dismissed entries,
cosmetic rewrites, and engine-generated bookkeeping. Derive confidence from source
quality and independent corroboration; relevance from a deadline or direct link to
active work. Key by memory ID + revision + conflict kind, with provenance attached.
Do not treat writing a memory as proof that its underlying inference is correct.
