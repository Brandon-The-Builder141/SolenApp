import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadPressureState } from "@/lib/autonomy/local-store";
import {
  applyAutonomyReflexIntent,
  detectAutonomyReflexIntent,
} from "@/lib/autonomy/reflex-intent";

describe("detectAutonomyReflexIntent", () => {
  it("detects the user going busy", () => {
    expect(detectAutonomyReflexIntent("I'm busy right now, talk later")).toEqual({
      name: "user_busy_on",
    });
    expect(detectAutonomyReflexIntent("can't chat, I'm in a meeting")).toEqual({
      name: "user_busy_on",
    });
    expect(detectAutonomyReflexIntent("do not disturb for the next hour")).toEqual({
      name: "user_busy_on",
    });
  });

  it("detects the user becoming free again, not the busy pattern", () => {
    expect(detectAutonomyReflexIntent("I'm free now")).toEqual({ name: "user_busy_off" });
    expect(detectAutonomyReflexIntent("okay I'm not busy anymore")).toEqual({
      name: "user_busy_off",
    });
    expect(detectAutonomyReflexIntent("I'm done with my meeting")).toEqual({
      name: "user_busy_off",
    });
  });

  it("detects a snooze request with a default duration", () => {
    expect(detectAutonomyReflexIntent("please stop bugging me")).toEqual({
      name: "snooze_all",
      durationMs: 2 * 60 * 60 * 1000,
    });
    expect(detectAutonomyReflexIntent("just leave me alone")).toMatchObject({
      name: "snooze_all",
    });
  });

  it("parses an explicit snooze duration in minutes, hours, or words", () => {
    expect(detectAutonomyReflexIntent("snooze notifications for 30 minutes")).toEqual({
      name: "snooze_all",
      durationMs: 30 * 60000,
    });
    expect(detectAutonomyReflexIntent("leave me alone for 2 hours")).toEqual({
      name: "snooze_all",
      durationMs: 2 * 3600000,
    });
    expect(detectAutonomyReflexIntent("leave me alone for an hour")).toEqual({
      name: "snooze_all",
      durationMs: 3600000,
    });
  });

  it("returns null for ordinary conversation", () => {
    expect(detectAutonomyReflexIntent("what's the weather like today")).toBeNull();
    expect(detectAutonomyReflexIntent("I've been busy with work lately")).toBeNull();
  });
});

describe("applyAutonomyReflexIntent", () => {
  let directory: string;
  const previous = process.env.SOLEN_AUTONOMY_STORE_DIR;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), "solen-reflex-"));
    process.env.SOLEN_AUTONOMY_STORE_DIR = directory;
  });

  afterEach(async () => {
    if (previous === undefined) delete process.env.SOLEN_AUTONOMY_STORE_DIR;
    else process.env.SOLEN_AUTONOMY_STORE_DIR = previous;
    await rm(directory, { recursive: true, force: true });
  });

  it("persists user_busy_on and user_busy_off", async () => {
    await applyAutonomyReflexIntent({ name: "user_busy_on" }, 1_000);
    expect((await loadPressureState()).userBusy).toBe(true);

    await applyAutonomyReflexIntent({ name: "user_busy_off" }, 2_000);
    expect((await loadPressureState()).userBusy).toBe(false);
  });

  it("persists a snooze across every bucket", async () => {
    await applyAutonomyReflexIntent({ name: "snooze_all", durationMs: 60_000 }, 1_000);
    const state = await loadPressureState();
    expect(state.snoozes).toHaveLength(5);
    expect(state.snoozes?.every((entry) => entry.topic === null && entry.untilMs === 61_000)).toBe(
      true
    );
  });
});
