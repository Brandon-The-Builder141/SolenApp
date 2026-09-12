import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth/session", () => ({
  getSessionState: vi.fn(async () => ({ configured: true, user: null })),
}));

import { POST as filesPost } from "@/app/api/tools/files/route";
import { POST as writesPost } from "@/app/api/tools/write-proposals/route";

function request(body: unknown) {
  return new Request("http://localhost/api/tools", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("file tool authentication", () => {
  it("blocks file reads when configured auth has no signed-in user", async () => {
    const response = await filesPost(request({ name: "read_file", path: "README.md" }));
    expect(response.status).toBe(401);
  });

  it("blocks write approvals when configured auth has no signed-in user", async () => {
    const response = await writesPost(request({ approved: true, proposalId: crypto.randomUUID() }));
    expect(response.status).toBe(401);
  });
});
