import { describe, expect, it } from "vitest";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { detectReadOnlyToolIntent, executeReadOnlyTool } from "@/lib/tools/read-only-files";

describe("read-only file tools", () => {
  it("detects a README read request", () => {
    const intent = detectReadOnlyToolIntent([{ role: "user", content: "read the README" }]);

    expect(intent).toEqual({ name: "read_file", path: "README.md" });
  });

  it("detects a workspace listing request", () => {
    const intent = detectReadOnlyToolIntent([
      { role: "user", content: "list the files in the project" },
    ]);

    expect(intent).toEqual({ name: "list_directory", path: undefined });
  });

  it("detects a search request", () => {
    const intent = detectReadOnlyToolIntent([
      { role: "user", content: 'search for "Solen" in the project' },
    ]);

    expect(intent).toEqual({ name: "search_files", path: undefined, query: "Solen" });
  });

  it("reads a workspace file", async () => {
    const result = await executeReadOnlyTool({ name: "read_file", path: "README.md" });

    expect(result.ok).toBe(true);
    expect(result.name).toBe("read_file");
    expect(result.content).toContain("Solen");
  });

  it("lists the workspace without ignored dependency folders", async () => {
    const result = await executeReadOnlyTool({ name: "list_directory" });

    expect(result.ok).toBe(true);
    expect(result.content).toContain("README.md");
    expect(result.content).not.toContain("node_modules");
  });

  it("searches workspace text", async () => {
    const directory = await mkdtemp(path.join(process.cwd(), "file-search-test-"));
    try {
      await writeFile(path.join(directory, "README.md"), "Solen search fixture");
      const result = await executeReadOnlyTool({
        name: "search_files",
        path: path.basename(directory),
        query: "Solen",
      });
      expect(result.ok).toBe(true);
      expect(result.content).toContain("README.md:1: Solen search fixture");
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("rejects paths outside the workspace", async () => {
    await expect(
      executeReadOnlyTool({ name: "read_file", path: "../package.json" })
    ).rejects.toThrow("outside Solen's safe workspace area");
  });

  it("rejects protected environment files", async () => {
    await expect(executeReadOnlyTool({ name: "read_file", path: ".env.local" })).rejects.toThrow(
      "protected"
    );
  });

  it("does not follow a directory link outside the workspace", async () => {
    const outside = await mkdtemp(path.join(os.tmpdir(), "solen-read-outside-"));
    const fixtureRoot = path.join(process.cwd(), ".solen-test", "read-link-fixture");
    const inside = path.join(fixtureRoot, "read-link");
    try {
      await mkdir(path.dirname(inside), { recursive: true });
      await writeFile(path.join(outside, "secret.txt"), "outside secret");
      await symlink(outside, inside, "junction");
      await expect(
        executeReadOnlyTool({
          name: "read_file",
          path: ".solen-test/read-link-fixture/read-link/secret.txt",
        })
      ).rejects.toThrow("resolves outside");
    } finally {
      await rm(fixtureRoot, { recursive: true, force: true });
      await rm(outside, { recursive: true, force: true });
    }
  });
});
