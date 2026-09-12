# Core reliability pass: storage and startup

## Pressure storage

The recorded overnight failure was EPERM at save_pressure_state. That establishes a Windows
filesystem denial, not which process caused it. Sync software or scanners are possible causes,
not proven causes. The state writer previously attempted rename once.

Atomic replacement now retries EPERM, EACCES and EBUSY five times after the initial attempt,
waiting 50, 100, 200, 400 and 800 milliseconds. The existing target is never deleted to force a
replacement. Exhaustion preserves the old target and propagates the failure for persistent logging.
Temporary-file cleanup cannot replace the primary error; cleanup failure logs an explicit event.
Lock release uses the same bounded retry. Abandoned locks and persistent permission failures still
require investigation; this does not silently reset or steal state.

Fault-injection tests exercise transient denial, permanent denial with retained old contents, and
non-retryable disk-full errors. The actual source of the original denial has not been reproduced.

## Desktop startup

The existing desktop shortcut invokes start-solen-desktop.cmd, which now runs
start-solen-server.ps1 first. If port 3000 is free it starts Next through Node with hidden windows,
using a unique .solen/startup timestamp log pair instead of overwriting earlier logs. It reuses an
existing listener only after readiness checks; it does not kill unrelated processes on that port.

Before Electron launches, wait-for-solen.mjs checks the chat page, schedules JSON shape, and voice
route OPTIONS/POST support. Failure stops launch visibly rather than opening a broken companion.
The wait is bounded around one minute plus an in-flight probe. These checks do not create reminders
or invoke transcription/models. Passing is route readiness, not proof that every backend is healthy.

The live reuse-server path and missing-route rejection were verified. An unattended Windows reboot
and full installed-app lifecycle have not been certified. Solen still uses the development server;
packaging and switching to a managed production runtime remain separate reliability work.

## Follow-up found during verification

A real observation tick persisted successfully but produced would_notify decisions for generic
conversation terms including little and gonna. No notifications were delivered. Topic extraction
quality needs a regression-driven correction before proactive delivery can be enabled.

The subsequent correction excludes conversational filler including little, gonna, bit and here.
Regression tests retain arbitrary project anchors alongside that filler. A live tick after the
correction returned zero candidates and reconciled the old filler signals out of state. Historical
decision logs are retained unchanged. This fixes observed noise, not all possible lexical ambiguity.

## OpenRouter retirement handling

The live catalog no longer listed minimax/minimax-m3:free. Existing saved selections and stale chat
requests now migrate that exact retired ID to openrouter/free. The Settings list no longer offers
the retired model. Other unsupported IDs still fail validation; this migration cannot select a
paid model. The provider response reports the actual returned model instead of only the router ID.
The live app endpoint returned an OpenRouter response using the migrated selection. The alternative
Gemma free route was catalogued but returned HTTP 429 during verification; free capacity is not
guaranteed. Health-response quality is not established for every model the free router may select.

## Chat and reminder verification (2026-09-11)

The chat previously sent its entire displayed history to an API limited to 24 messages. A real
long conversation reached that limit and returned Invalid assistant request, even for reminder
commands. The client now sends the latest 24 messages through assistantRequestMessages. Historical
messages are bounded to 4000 characters; the newest input is never silently truncated. The displayed
history is unchanged. Regression tests cover a 61-message conversation and oversized history/input.

Settings now refreshes its schedule list every 15 seconds while visible, serializes refreshes with
mutations, and distinguishes initial loading and errors from an empty list.

Live browser verification used the existing long conversation, without clearing it:

- Sent a one-minute reminder named Solen September reliability verification.
- Received the actual saved schedule receipt, id 3674fb16-5cc0-4a94-8ace-cd287826b5d0.
- Settings visibly showed Active 1 with that title.
- With Electron running, the schedule became inactive after its due time.
- The same Settings page changed to Active 0 without navigation or a manual refresh. Before/after
  screenshots were inspected. Native Windows toast appearance was not visually verified.
- All 203 tests, lint, and the production build passed. The server remains available on port 3000.

## Remaining reliability work

These are open issues, not completed guarantees:

- The web server alone does not run reminders while the browser stays on Settings. Electron or
  the standalone scheduler must run; the chat page also polls while mounted. A shared web runner
  needs verification before claiming reminder delivery on every route without Electron.
- Schedule, notification, and autonomy stores now share atomic JSON replacement and owner-aware
  filesystem transaction locks. Dead owners and old metadata-free locks are reclaimed through an
  atomic rename; live owners are never stolen. Transient Windows access failures are retried and
  cannot be mistaken for abandoned ownership. Invalid stored records fail without overwriting data.
- Reminder advancement atomically records an outbox entry. Every tick retries that outbox using the
  original occurrence ID, and queue insertion precedes acknowledgement. The schedule and notification
  stores retain concurrent updates. Active reminders and occurrence IDs are no longer silently
  truncated at 250 or hidden after 20.
- Electron and the standalone scheduler serialize native notification delivery through one
  operating-system-held loopback lease and one .solen/native-delivered.json ledger. The lease releases
  automatically on normal exit or crash. Failed notifications retry; old ledgers migrate without
  allowing malformed legacy data to block current delivery. A live contention check confirmed that
  Electron deferred while another owner held the lease and resumed on its next 15-second poll.
- The standard npm test gate now runs 254 Vitest cases plus 13 desktop, runner, gateway, and startup
  cases.
  Typecheck, lint, production build, and live schedule/autonomy ticks pass. Atomic rename cannot
  guarantee persistence through storage-device failure. A crash after OS acceptance but before the
  shared ledger write can still repeat a popup, which is preferable to silently losing it.
- Notification and reminder history currently grows without coordinated archival. Safe retention
  rules need to preserve unread entries and occurrence IDs required for deduplication.
- Local memory now uses the shared atomic file-store primitives at `.solen/memories.json`. Chat and
  the Memory page use the same store across desktop and phone, existing browser-local records migrate
  without replacing server records, and no arbitrary 30/100-item cap silently drops history. Explicit
  remember commands are acknowledged only after persistence. Repeated equivalent inferred preferences
  promote after separate evidence, short-term context expires after 48 hours, dismissed records remain
  reviewable, and corrections/restores persist. A live grounded query excluded dismissed and expired
  entries and returned no saved facts through `memory-tools` without calling a language model.
- The local memory file is plaintext under the Windows user's application folder. The classifier rejects
  obvious credentials and financial identifiers, but filesystem/backup encryption remains an operating
  system responsibility.
- File reads and approved writes now share a real-path workspace boundary. Direct and symlink/junction
  escapes, `.env`, `.git`, `.solen`, build/dependency internals, the workspace root, Windows device names,
  and alternate data streams are blocked. Replacements and text patches use same-directory atomic rename,
  and all file mutations are serialized.
- Write approvals are server-registered in `.solen/write-proposals.json` for 15 minutes. The browser sends
  only a proposal id; unknown, forged, cancelled, expired, changed-target, already-running, and replayed
  approvals are rejected. The proposal is marked applying before mutation so a crash cannot silently replay
  an ambiguous write. File routes require the configured Solen login. A live chat cycle created exact test
  content, rejected replay with HTTP 400, then removed the test file through a second approved proposal.
- The whole app is not release-certified: physical microphone behavior, installed desktop restart,
  provider failures, and the remaining file/autonomy paths need end-to-end acceptance checks.
  Keep the feature freeze and autonomy observation-only while addressing these gaps.
- Electron now applies an origin-restricted, audio-only media permission policy for the configured
  Solen URL. Browser-level permission checks and requests reject video, other origins, and unrelated
  permissions. Windows can still deny capture globally, so a physical microphone acceptance check
  remains required on the installed desktop application.
