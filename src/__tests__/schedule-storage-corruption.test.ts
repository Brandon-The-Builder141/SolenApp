import { mkdtemp, readFile, rm, writeFile, mkdir, utimes } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createLocalSchedule, listLocalSchedules, fireDueLocalSchedules } from "@/lib/scheduling/local-store";
import { drainUnreadScheduleNotifications, enqueueScheduleNotifications } from "@/lib/scheduling/notification-queue";

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "solen-storage-test-"));
  vi.stubEnv("SOLEN_SCHEDULE_STORE_DIR", directory);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(directory, { recursive: true, force: true });
});

it.each(["", "{broken", "null", '{"items":null}'])("preserves invalid schedule data instead of overwriting it: %s", async (raw) => {
  const file = path.join(directory, "schedules.json");
  await writeFile(file, raw);
  await expect(createLocalSchedule({ title: "test", when: "+30m" })).rejects.toThrow();
  expect(await readFile(file, "utf8")).toBe(raw);
});

it.each(["", "{broken", "null", '{"notifications":null}'])("does not silently drain invalid notification data: %s", async (raw) => {
  const file = path.join(directory, "schedule-notifications.json");
  await writeFile(file, raw);
  await expect(drainUnreadScheduleNotifications()).rejects.toThrow();
  expect(await readFile(file, "utf8")).toBe(raw);
});

it("only initializes missing files as empty stores", async () => {
  expect(await listLocalSchedules()).toEqual([]);
  expect(await drainUnreadScheduleNotifications()).toEqual([]);
});

it("propagates filesystem read errors instead of treating them as an empty store", async () => {
  await mkdir(path.join(directory, "schedules.json"));
  await expect(listLocalSchedules()).rejects.toThrow();
});

it("retains concurrent creates and allows only one tick to claim each reminder", async () => {
  const created = await Promise.all(Array.from({ length: 12 }, (_, i) => createLocalSchedule({ title: `Concurrent ${i}`, when: "+30m" })));
  expect(await listLocalSchedules()).toHaveLength(12);
  const now = Math.max(...created.map((item) => item.nextFireAtMs)) + 1;
  const ticks = await Promise.all([fireDueLocalSchedules(now), fireDueLocalSchedules(now)]);
  expect(ticks.flatMap((tick) => tick.fired)).toHaveLength(12);
  expect(await listLocalSchedules()).toEqual([]);
});

it("retains concurrent queue updates and never drains the same entry twice", async () => {
  const one = await createLocalSchedule({ title: "Queue one", when: "+30m" });
  const two = { ...one, id: "second", title: "Queue two" };
  await Promise.all([enqueueScheduleNotifications([one]), enqueueScheduleNotifications([two])]);
  const drained = await Promise.all([drainUnreadScheduleNotifications(), drainUnreadScheduleNotifications()]);
  expect(drained.flat().map((item) => item.scheduleId).sort()).toEqual([one.id, two.id].sort());
});

it("does not delete old active reminders at the 250-record boundary or hide them after 20", async () => {
  const one = await createLocalSchedule({ title: "Original active", when: "+30m" });
  const items = Array.from({ length: 250 }, (_, i) => ({ ...one, id: `reminder-${i}` }));
  await writeFile(path.join(directory, "schedules.json"), JSON.stringify({ items }));
  await createLocalSchedule({ title: "Newest", when: "+30m" });
  const active = await listLocalSchedules();
  expect(active).toHaveLength(251);
  expect(active.some((item) => item.id === "reminder-0")).toBe(true);
  expect(await listLocalSchedules(20)).toHaveLength(20);
});

it.each([{ nextFireAtMs: null }, { active: "yes" }, { timezone: "Not/AZone" }, { recurrence: "never" }])("rejects an invalid stored record without changing it: %j", async (invalid) => {
  const one = await createLocalSchedule({ title: "Invalid record", when: "+30m" });
  const file = path.join(directory, "schedules.json");
  const raw = JSON.stringify({ items: [{ ...one, ...invalid }] });
  await writeFile(file, raw);
  await expect(createLocalSchedule({ title: "New", when: "+30m" })).rejects.toThrow();
  expect(await readFile(file, "utf8")).toBe(raw);
});

it("rejects malformed outbox entries and queue entries instead of discarding them", async () => {
  await writeFile(path.join(directory, "schedules.json"), JSON.stringify({ items: [], pendingNotifications: [{ item: null, firedAtMs: 0 }] }));
  await expect(listLocalSchedules()).rejects.toThrow();
  await writeFile(path.join(directory, "schedule-notifications.json"), JSON.stringify({ notifications: [{ id: "bad" }] }));
  await expect(drainUnreadScheduleNotifications()).rejects.toThrow();
});

it("recovers a lock left by a dead process", async () => {
  const lock = path.join(directory, "schedules.json.lock");
  await mkdir(lock);
  await writeFile(path.join(lock, "owner.json"), JSON.stringify({
    pid: 99_999_999, token: "dead-owner", acquiredAtMs: Date.now() - 60_000,
  }));
  const created = await Promise.all([
    createLocalSchedule({ title: "Recovered after crash A", when: "+30m" }),
    createLocalSchedule({ title: "Recovered after crash B", when: "+30m" }),
  ]);
  expect(created.map((item) => item.title).sort()).toEqual([
    "Recovered after crash A", "Recovered after crash B",
  ]);
  expect(await listLocalSchedules()).toHaveLength(2);
  await expect(readFile(path.join(lock, "owner.json"), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
});

it("recovers an old empty lock left by a crash before owner metadata was written", async () => {
  const lock = path.join(directory, "schedules.json.lock");
  await mkdir(lock);
  const old = new Date(Date.now() - 10_000);
  await utimes(lock, old, old);
  const created = await createLocalSchedule({ title: "Recovered empty lock", when: "+30m" });
  expect(created.title).toBe("Recovered empty lock");
});
