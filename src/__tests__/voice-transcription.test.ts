import { describe, expect, it, vi } from "vitest";
vi.mock("@/lib/auth/session", () => ({
  getSessionState: vi.fn(async () => ({ configured: false, user: null })),
}));
import { POST } from "@/app/api/voice/transcribe/route";

describe("local voice upload validation", () => {
  it("rejects unsupported content without launching transcription", async () => {
    const response = await POST(
      new Request("http://localhost/api/voice/transcribe", {
        method: "POST",
        body: "not audio",
        headers: { "Content-Type": "text/plain" },
      })
    );
    expect(response.status).toBe(415);
  });
  it("rejects empty recordings", async () => {
    const response = await POST(
      new Request("http://localhost/api/voice/transcribe", {
        method: "POST",
        body: new Uint8Array(),
        headers: { "Content-Type": "audio/webm" },
      })
    );
    expect(response.status).toBe(400);
  });
  it("rejects oversized recordings", async () => {
    const response = await POST(
      new Request("http://localhost/api/voice/transcribe", {
        method: "POST",
        body: new Uint8Array(8 * 1024 * 1024 + 1),
        headers: { "Content-Type": "audio/webm" },
      })
    );
    expect(response.status).toBe(413);
  });
});
