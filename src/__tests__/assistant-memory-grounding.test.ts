import { rm } from "node:fs/promises";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/session", () => ({
  getSessionState: vi.fn(async () => ({ configured: false, user: null })),
}));

import { POST } from "@/app/api/assistant/route";

const STORE_DIR = path.join(process.cwd(), ".solen-test", "assistant-memory-grounding");

function request(content: string) {
  return new NextRequest("http://localhost/api/assistant", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      messages: [{ role: "user", content }],
      localMemoryContext: ["Conversation mode: casual"],
      preferredProvider: "local",
    }),
  });
}

beforeEach(async () => {
  process.env.SOLEN_MEMORY_STORE_DIR = STORE_DIR;
  await rm(STORE_DIR, { recursive: true, force: true });
});

afterEach(async () => {
  delete process.env.SOLEN_MEMORY_STORE_DIR;
  await rm(STORE_DIR, { recursive: true, force: true });
});

describe("assistant memory grounding", () => {
  it("acknowledges explicit memory only after saving it locally", async () => {
    const response = await POST(request("Remember this: my favorite color is teal."));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toMatchObject({
      content: "Got it. I'll remember that.",
      model: "memory-tools",
    });
    expect(data.memoryItems[0]).toMatchObject({
      status: "saved",
      statement: "My favorite color is teal.",
    });
  });

  it("answers memory questions only from the persisted local store", async () => {
    await POST(request("Remember this: my favorite color is teal."));
    const response = await POST(request("What do you remember about me?"));
    const data = await response.json();

    expect(data.content).toContain("My favorite color is teal.");
    expect(data.content).not.toContain("Conversation mode");
    expect(data.toolExecutions[0]).toMatchObject({ name: "memory_list", ok: true });
  });

  it("reports an empty store without asking a model to invent an answer", async () => {
    const response = await POST(request("What do you remember about me?"));
    const data = await response.json();

    expect(data.content).toBe("I don't have anything saved about you yet.");
    expect(data.model).toBe("memory-tools");
  });
});
