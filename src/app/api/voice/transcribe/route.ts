import { spawn } from "node:child_process";
import path from "node:path";
import { getSessionState } from "@/lib/auth/session";

export const runtime = "nodejs";
const MAX_BYTES = 8 * 1024 * 1024;
let busy = false;

export async function POST(request: Request) {
  const session = await getSessionState();
  if (session.configured && !session.user)
    return Response.json({ error: "Sign in to use voice." }, { status: 401 });
  if (
    !/^(audio\/(webm|ogg|mp4|wav)|video\/webm)(;|$)/i.test(
      request.headers.get("content-type") || ""
    )
  ) {
    return Response.json({ error: "Unsupported recording format." }, { status: 415 });
  }
  if (busy)
    return Response.json(
      { error: "Solen is transcribing another recording. Try again shortly." },
      { status: 429 }
    );
  busy = true;
  try {
    const reader = request.body?.getReader();
    if (!reader) return Response.json({ error: "No recording received." }, { status: 400 });
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BYTES) {
        await reader.cancel();
        return Response.json(
          { error: "Recording is too large. Keep it under one minute." },
          { status: 413 }
        );
      }
      chunks.push(value);
    }
    if (!size) return Response.json({ error: "The recording was empty." }, { status: 400 });
    const text = await new Promise<string>((resolve, reject) => {
      const child = spawn(
        /*turbopackIgnore: true*/ process.env.SOLEN_PYTHON || "python",
        [path.join(process.cwd(), "scripts", "transcribe-local.py")],
        {
          windowsHide: true,
          stdio: ["pipe", "pipe", "pipe"],
        }
      );
      let output = "";
      const timer = setTimeout(() => {
        child.kill();
        reject(new Error("Local transcription timed out."));
      }, 90000);
      const abort = () => {
        child.kill();
        reject(new Error("Transcription cancelled."));
      };
      request.signal.addEventListener("abort", abort, { once: true });
      child.stdout.on("data", (chunk) => {
        output += chunk.toString();
      });
      child.stderr.resume();
      child.stdin.on("error", () => {});
      child.on("error", () =>
        reject(new Error("Local voice requires Python and faster-whisper. Check the voice setup."))
      );
      child.on("close", (code) => {
        clearTimeout(timer);
        request.signal.removeEventListener("abort", abort);
        if (code !== 0)
          return reject(
            new Error(
              "Local transcription failed. Check the cached Whisper model and Python installation."
            )
          );
        try {
          resolve((JSON.parse(output) as { text: string }).text);
        } catch {
          reject(new Error("Local transcription returned an invalid result."));
        }
      });
      child.stdin.end(Buffer.concat(chunks));
    });
    return Response.json({ text, provider: "local-whisper" });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Transcription failed." },
      { status: 503 }
    );
  } finally {
    busy = false;
  }
}
