import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export async function probeSolen(base = "http://localhost:3000") {
  const page = await fetch(`${base}/assistant`, { signal: AbortSignal.timeout(5000) });
  if (!page.ok || !(await page.text()).includes("Solen"))
    throw new Error("Solen chat is not ready.");
  const schedules = await fetch(`${base}/api/schedules`, { signal: AbortSignal.timeout(5000) });
  if (!schedules.ok || !Array.isArray((await schedules.json()).schedules))
    throw new Error("Solen schedules are not ready.");
  const voice = await fetch(`${base}/api/voice/transcribe`, {
    method: "OPTIONS",
    signal: AbortSignal.timeout(5000),
  });
  if (!voice.ok || !voice.headers.get("allow")?.includes("POST"))
    throw new Error("Solen voice route is not ready.");
}

export async function waitForSolen(base, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  do {
    try {
      await probeSolen(base);
      return;
    } catch (error) {
      lastError = error;
    }
    if (Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 1000));
  } while (Date.now() < deadline);
  throw lastError;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    await waitForSolen();
    console.log("Solen chat, schedules and voice routes are ready.");
  } catch (error) {
    console.error(`Solen could not start: ${error.message}`);
    process.exitCode = 1;
  }
}
