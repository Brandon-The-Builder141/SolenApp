import { mkdir, mkdtemp, readFile, readdir, rm, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { withAutonomyLock, writeLocalJson } from "@/lib/autonomy/local-store";

const renameMock = vi.hoisted(() => vi.fn());
vi.mock("node:fs/promises", async (original) => {
  const fs = await original<typeof import("node:fs/promises")>();
  return { ...fs, rename: renameMock };
});
let directory: string;
const previous = process.env.SOLEN_AUTONOMY_STORE_DIR;
beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "solen-storage-"));
  process.env.SOLEN_AUTONOMY_STORE_DIR = directory;
  const fs = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
  renameMock.mockReset().mockImplementation(fs.rename);
  await writeLocalJson("state.json", { retained: true });
  renameMock.mockClear();
});
afterEach(async () => {
  if (previous === undefined) delete process.env.SOLEN_AUTONOMY_STORE_DIR;
  else process.env.SOLEN_AUTONOMY_STORE_DIR = previous;
  await rm(directory, { recursive: true, force: true });
});

it("retries a transient Windows replacement denial without deleting the current state", async () => {
  renameMock.mockImplementationOnce(async () => {
    expect(JSON.parse(await readFile(path.join(directory, "state.json"), "utf8"))).toEqual({
      retained: true,
    });
    throw Object.assign(new Error("busy"), { code: "EPERM" });
  });
  await writeLocalJson("state.json", { recovered: true });
  expect(renameMock).toHaveBeenCalledTimes(2);
  expect(JSON.parse(await readFile(path.join(directory, "state.json"), "utf8"))).toEqual({
    recovered: true,
  });
  expect(await readdir(directory)).toEqual(["state.json"]);
});

it("bounds retries and preserves the old file on permanent denial", async () => {
  const error = Object.assign(new Error("denied"), { code: "EPERM" });
  renameMock.mockRejectedValue(error);
  await expect(writeLocalJson("state.json", { lost: true })).rejects.toBe(error);
  expect(renameMock).toHaveBeenCalledTimes(6);
  expect(JSON.parse(await readFile(path.join(directory, "state.json"), "utf8"))).toEqual({
    retained: true,
  });
  expect(await readdir(directory)).toEqual(["state.json"]);
});

it("does not retry unrelated filesystem errors", async () => {
  renameMock.mockRejectedValue(Object.assign(new Error("disk full"), { code: "ENOSPC" }));
  await expect(writeLocalJson("state.json", {})).rejects.toMatchObject({ code: "ENOSPC" });
  expect(renameMock).toHaveBeenCalledTimes(1);
});

it("recovers an autonomy lock left by a dead process", async () => {
  const lock = path.join(directory, "pressure-tick.lock");
  await mkdir(lock);
  await writeFile(path.join(lock, "owner.json"), JSON.stringify({
    pid: 99_999_999, token: "dead-owner", acquiredAtMs: Date.now() - 60_000,
  }));
  expect(await withAutonomyLock("pressure-tick", async () => "recovered")).toBe("recovered");
  expect((await readdir(directory)).some((entry) => entry.includes("pressure-tick.lock"))).toBe(false);
});

it("recovers an old autonomy lock with no owner metadata", async () => {
  const lock = path.join(directory, "observation-log.lock");
  await mkdir(lock);
  const old = new Date(Date.now() - 10_000);
  await utimes(lock, old, old);
  expect(await withAutonomyLock("observation-log", async () => "recovered")).toBe("recovered");
});
