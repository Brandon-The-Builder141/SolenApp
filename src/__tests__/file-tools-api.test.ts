import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/tools/files/route";

function request(body: unknown) {
  return new Request("http://localhost/api/tools/files", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("file tools API", () => {
  it("lists workspace files read-only", async () => {
    const response = await POST(request({ name: "list_directory", path: "." }));
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data).toMatchObject({
      name: "list_directory",
      ok: true,
    });
    expect(data.content).toContain("package.json");
  });

  it("rejects invalid file tool requests", async () => {
    const response = await POST(request({ name: "delete_file", path: "README.md" }));
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.error).toBe("Invalid file tool request.");
  });
});
