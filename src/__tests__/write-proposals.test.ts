import { access, mkdir, mkdtemp, readFile, rm, symlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  applyWriteProposal,
  detectWriteProposalIntent,
  writeProposalSchema,
} from "@/lib/tools/write-proposals";

const TEST_ROOT = path.join(process.cwd(), ".solen-test", "write-proposal-files");
const TEST_FILE = ".solen-test/write-proposal-files/solen-write-proposal-test.txt";

afterEach(async () => {
  await rm(TEST_ROOT, { recursive: true, force: true });
});

describe("write proposals", () => {
  it("detects a create-file request without applying it", () => {
    const result = detectWriteProposalIntent([
      { role: "user", content: `create file ${TEST_FILE} with "hello Solen"` },
    ]);

    expect(result?.proposal).toMatchObject({
      action: "create_file",
      path: TEST_FILE,
      content: "hello Solen",
      status: "pending",
    });
  });

  it("requires a valid pending proposal shape", () => {
    expect(writeProposalSchema.safeParse({ path: TEST_FILE }).success).toBe(false);
  });

  it("applies an approved create proposal inside the workspace", async () => {
    const result = detectWriteProposalIntent([
      { role: "user", content: `create file ${TEST_FILE} with "hello Solen"` },
    ]);

    expect(result?.proposal).toBeDefined();
    const applied = await applyWriteProposal(result!.proposal!);

    expect(applied).toMatchObject({ ok: true, path: TEST_FILE, action: "create_file" });
    await expect(readFile(path.join(process.cwd(), TEST_FILE), "utf8")).resolves.toBe(
      "hello Solen"
    );
  });

  it("rejects proposal paths outside the workspace", () => {
    expect(() =>
      detectWriteProposalIntent([
        { role: "user", content: `create file ../outside.txt with "nope"` },
      ])
    ).toThrow("outside Solen's safe workspace area");
  });

  it("rejects proposals targeting protected paths or the workspace root", async () => {
    expect(() =>
      detectWriteProposalIntent([{ role: "user", content: 'replace file .env.local with "nope"' }])
    ).toThrow("protected");

    await expect(
      applyWriteProposal({
        id: crypto.randomUUID(),
        action: "delete_path",
        path: ".",
        content: "",
        status: "pending",
        summary: "Delete root.",
        createdAt: new Date().toISOString(),
      })
    ).rejects.toThrow("safe workspace area");
  });

  it("rejects Windows device names and alternate data streams", async () => {
    expect(() =>
      detectWriteProposalIntent([{ role: "user", content: 'create file CON.txt with "nope"' }])
    ).toThrow("Windows-reserved");
    await expect(
      applyWriteProposal({
        id: crypto.randomUUID(),
        action: "create_file",
        path: "safe.txt:stream",
        content: "nope",
        status: "pending",
        summary: "Unsafe stream.",
        createdAt: new Date().toISOString(),
      })
    ).rejects.toThrow("Windows-reserved");
  });

  it("does not create files through a directory link outside the workspace", async () => {
    const outside = await mkdtemp(path.join(os.tmpdir(), "solen-write-outside-"));
    const inside = path.join(TEST_ROOT, "write-link");
    try {
      await mkdir(path.dirname(inside), { recursive: true });
      await symlink(outside, inside, "junction");
      await expect(
        applyWriteProposal({
          id: crypto.randomUUID(),
          action: "create_file",
          path: ".solen-test/write-proposal-files/write-link/escaped.txt",
          content: "nope",
          status: "pending",
          summary: "Unsafe create.",
          createdAt: new Date().toISOString(),
        })
      ).rejects.toThrow("resolves outside");
      await expect(access(path.join(outside, "escaped.txt"))).rejects.toThrow();
    } finally {
      await rm(TEST_ROOT, { recursive: true, force: true });
      await rm(outside, { recursive: true, force: true });
    }
  });
});
