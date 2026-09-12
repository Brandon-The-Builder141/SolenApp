import { runAutonomyTick } from "@/lib/autonomy/tick";
import { appendAutonomyLog, type ObservationLogEntry } from "@/lib/autonomy/observation-log";
export const runtime = "nodejs";
export async function POST() {
  try {
    return Response.json(await runAutonomyTick());
  } catch (error) {
    const failure = error as Error & { stage?: string; cause?: Error & { code?: string } };
    // Do not log raw exception messages: JSON parse errors can contain private journal text.
    const entry: ObservationLogEntry = {
      event: "autonomy.tick_failed",
      observationOnly: true,
      timestampMs: Date.now(),
      stage: failure.stage ?? "unknown",
      errorName: failure.cause?.name ?? failure.name,
      errorCode: failure.cause?.code,
    };
    console.error(JSON.stringify(entry));
    await appendAutonomyLog([entry]).catch(() =>
      console.error(
        JSON.stringify({
          event: "autonomy.log_failed",
          timestampMs: Date.now(),
          observationOnly: true,
        })
      )
    );
    return Response.json(
      { error: "Autonomy observation tick failed.", observationOnly: true },
      { status: 503 }
    );
  }
}
