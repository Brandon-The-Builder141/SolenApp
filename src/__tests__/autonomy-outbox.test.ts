import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { drainUnreadAutonomyMessages, enqueueAutonomyMessage } from "@/lib/autonomy/outbox";

let directory: string;
const previous = process.env.SOLEN_AUTONOMY_STORE_DIR;

beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "solen-outbox-"));
  process.env.SOLEN_AUTONOMY_STORE_DIR = directory;
});

afterEach(async () => {
  if (previous === undefined) delete process.env.SOLEN_AUTONOMY_STORE_DIR;
  else process.env.SOLEN_AUTONOMY_STORE_DIR = previous;
  await rm(directory, { recursive: true, force: true });
});

describe("autonomy outbox", () => {
  it("drains only unread messages and marks them read", async () => {
    await enqueueAutonomyMessage({
      topic: "review project",
      bucket: "follow_up",
      content: "I noticed review project is still overdue.",
      createdAtMs: 1_000,
    });

    const first = await drainUnreadAutonomyMessages(2_000);
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({
      topic: "review project",
      bucket: "follow_up",
      content: "I noticed review project is still overdue.",
      createdAtMs: 1_000,
      readAtMs: 2_000,
    });

    expect(await drainUnreadAutonomyMessages(3_000)).toEqual([]);
  });

  it("keeps messages queued across multiple enqueues until drained", async () => {
    await enqueueAutonomyMessage({
      topic: "topic-a",
      bucket: "attention",
      content: "First message about topic-a.",
      createdAtMs: 1_000,
    });
    await enqueueAutonomyMessage({
      topic: "topic-b",
      bucket: "concern",
      content: "Second message about topic-b.",
      createdAtMs: 2_000,
    });

    const drained = await drainUnreadAutonomyMessages(3_000);
    expect(drained).toHaveLength(2);
    expect(drained.map((message) => message.topic)).toEqual(["topic-a", "topic-b"]);
  });

  it("assigns each message a unique id", async () => {
    const a = await enqueueAutonomyMessage({
      topic: "topic-a",
      bucket: "attention",
      content: "Message one.",
      createdAtMs: 1_000,
    });
    const b = await enqueueAutonomyMessage({
      topic: "topic-a",
      bucket: "attention",
      content: "Message two.",
      createdAtMs: 1_001,
    });
    expect(a.id).not.toBe(b.id);
  });
});
