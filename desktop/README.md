# Solen desktop

Open the Solen desktop shortcut or run `scripts/start-solen-desktop.cmd`.
The launcher starts the local web server if needed. Electron retries loading
while that server starts, runs reminder checks every 15 seconds, and shows
native reminder notifications. Clicking a notification restores the window.

Closing the window hides it to the tray. Use Open Solen or the shortcut to
restore it. Only one desktop instance runs at a time. Tray Quit exits Electron
and its reminder loop; the separately launched web server remains available.
Reminders do not fire while the computer is asleep or the desktop is quit
unless the standalone scheduler is running. Do not run the standalone
scheduler alongside Electron, because it has its own Windows notifications.

## Verification

With the server running and Solen desktop closed, run
`node scripts/check-desktop.mjs` with Playwright installed, or set
`SOLEN_PLAYWRIGHT_MODULE` to the file URL of an available Playwright ESM entry.
The check launches Electron, verifies hide/restore, schedules a test reminder,
waits for the native notification show event, exercises its click handler,
cancels the test reminder, and quits. It does not physically click the Windows
notification. A screenshot is written to `desktop-verification.png`.
