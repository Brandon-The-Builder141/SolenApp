import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  appendDreamEntry,
  listDreams,
  takeUnsurfacedDreamsForChat,
} from "@/lib/autonomy/dream-log";

let directory: string;
const previous = process.env.SOLEN_AUTONOMY_STORE_DIR;

beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "solen-dreams-"));
  process.env.SOLEN_AUTONOMY_STORE_DIR = directory;
});

afterEach(async () => {
  if (previous === undefined) delete process.env.SOLEN_AUTONOMY_STORE_DIR;
  else process.env.SOLEN_AUTONOMY_STORE_DIR = previous;
  await rm(directory, { recursive: true, force: true });
});

describe("dream log", () => {
  it("lists dreams newest first without mutating surfaced state", async () => {
    await appendDreamEntry({ topic: "a", bucket: "connection", content: "First.", createdAtMs: 1_000 });
    await appendDreamEntry({ topic: "b", bucket: "planning", content: "Second.", createdAtMs: 2_000 });

    const listed = await listDreams();
    expect(listed.map((dream) => dream.content)).toEqual(["Second.", "First."]);
    expect(listed.every((dream) => dream.surfacedInChatAtMs === null)).toBe(true);
  });

  it("takes only unsurfaced dreams for chat and marks them surfaced", async () => {
    await appendDreamEntry({ topic: "a", bucket: "connection", content: "First.", createdAtMs: 1_000 });
    await appendDreamEntry({ topic: "b", bucket: "planning", content: "Second.", createdAtMs: 2_000 });

    const taken = await takeUnsurfacedDreamsForChat(5, 3_000);
    expect(taken).toHaveLength(2);
    expect(taken.every((dream) => dream.surfacedInChatAtMs === 3_000)).toBe(true);

    expect(await takeUnsurfacedDreamsForChat(5, 4_000)).toEqual([]);
    const listed = await listDreams();
    expect(listed.every((dream) => dream.surfacedInChatAtMs === 3_000)).toBe(true);
  });

  it("respects the limit and takes the oldest unsurfaced dreams first", async () => {
    await appendDreamEntry({ topic: "a", bucket: "connection", content: "Oldest.", createdAtMs: 1_000 });
    await appendDreamEntry({ topic: "b", bucket: "connection", content: "Middle.", createdAtMs: 2_000 });
    await appendDreamEntry({ topic: "c", bucket: "connection", content: "Newest.", createdAtMs: 3_000 });

    const taken = await takeUnsurfacedDreamsForChat(1, 4_000);
    expect(taken).toHaveLength(1);
    expect(taken[0].content).toBe("Oldest.");
  });
});
