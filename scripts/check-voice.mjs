import assert from "node:assert/strict";
const { chromium } = await import(process.env.SOLEN_PLAYWRIGHT_MODULE || "playwright");
const fixture = process.env.SOLEN_VOICE_FIXTURE;
if (!fixture)
  throw new Error("Set SOLEN_VOICE_FIXTURE to a WAV saying: Remind me to stretch in an hour.");
const base = "http://localhost:3000";
const before = await (await fetch(`${base}/api/schedules`)).json();
const ids = new Set(before.schedules.map((item) => item.id));
const browser = await chromium.launch({
  channel: "msedge",
  headless: true,
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    `--use-file-for-fake-audio-capture=${fixture}`,
  ],
});
try {
  const page = await browser.newPage();
  await page.goto(`${base}/assistant`);
  await page.getByRole("button", { name: "Talk to Solen", exact: true }).click();
  const stop = page.getByRole("button", { name: "Stop recording and send" });
  await stop.waitFor();
  await new Promise((resolve) => setTimeout(resolve, 4000));
  const transcriptPromise = page.waitForResponse("**/api/voice/transcribe", { timeout: 100000 });
  await stop.click();
  const transcript = await transcriptPromise;
  assert.equal(transcript.status(), 200);
  const data = await transcript.json();
  assert.match(data.text, /stretch/i);
  console.log("PASS: real microphone recording decoded locally:", data.text);
  await page
    .getByText(/Scheduled stretch/)
    .first()
    .waitFor({ timeout: 150000 });
  await page.goto(`${base}/settings`);
  await page.getByRole("button", { name: "Cancel stretch", exact: true }).waitFor();
  console.log("PASS: spoken request created an active reminder in Settings");
  await page.screenshot({ path: "voice-verification.png" });
} finally {
  await browser.close();
  const after = await (await fetch(`${base}/api/schedules`)).json();
  for (const item of after.schedules) {
    if (!ids.has(item.id) && item.title === "stretch")
      await fetch(`${base}/api/schedules`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id }),
      });
  }
}
