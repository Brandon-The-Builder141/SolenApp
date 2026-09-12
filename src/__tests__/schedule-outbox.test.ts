import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createLocalSchedule, fireDueLocalSchedules, deliverPendingScheduleNotifications, cancelLocalSchedule } from "@/lib/scheduling/local-store";
import { enqueueScheduleNotifications, drainUnreadScheduleNotifications } from "@/lib/scheduling/notification-queue";
import { POST as tick } from "@/app/api/schedules/tick/route";

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "solen-outbox-test-"));
  vi.stubEnv("SOLEN_SCHEDULE_STORE_DIR", directory);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(directory, { recursive: true, force: true });
});
async function stored() {
  return JSON.parse(await readFile(path.join(directory, "schedules.json"), "utf8"));
}

it("recovers a fired reminder after restart even when no new reminders are due", async () => {
  const reminder = await createLocalSchedule({ title: "Outbox recovery", when: "+1m" });
  const firedAt = reminder.nextFireAtMs + 1;
  await fireDueLocalSchedules(firedAt);
  expect((await stored()).pendingNotifications).toHaveLength(1);
  vi.resetModules();
  const restarted = await import("@/lib/scheduling/local-store");
  expect((await restarted.fireDueLocalSchedules(firedAt + 1)).fired).toEqual([]);
  const delivered = await restarted.deliverPendingScheduleNotifications(enqueueScheduleNotifications);
  expect(delivered).toHaveLength(1);
  expect(delivered[0].firedAtMs).toBe(firedAt);
  expect((await stored()).pendingNotifications).toEqual([]);
});

it("keeps pending delivery on failure and retries without duplicate entries after enqueue-before-ack failure", async () => {
  const reminder = await createLocalSchedule({ title: "Retry recovery", when: "+1m" });
  await fireDueLocalSchedules(reminder.nextFireAtMs + 1);
  await expect(deliverPendingScheduleNotifications(async () => { throw new Error("Disk unavailable"); })).rejects.toThrow("Disk unavailable");
  expect((await stored()).pendingNotifications).toHaveLength(1);
  await expect(deliverPendingScheduleNotifications(async (items, time) => {
    await enqueueScheduleNotifications(items, time);
    throw new Error("Stopped before ack");
  })).rejects.toThrow("Stopped before ack");
  expect(await deliverPendingScheduleNotifications(enqueueScheduleNotifications)).toEqual([]);
  expect(await drainUnreadScheduleNotifications()).toHaveLength(1);
  expect(await drainUnreadScheduleNotifications()).toEqual([]);
  expect((await stored()).pendingNotifications).toEqual([]);
});

it("preserves pending deliveries across unrelated create and cancel operations", async () => {
  const reminder = await createLocalSchedule({ title: "Pending", when: "+1m" });
  await fireDueLocalSchedules(reminder.nextFireAtMs + 1);
  const other = await createLocalSchedule({ title: "Unrelated", when: "+30m" });
  await cancelLocalSchedule(other.id);
  expect((await stored()).pendingNotifications).toHaveLength(1);
  expect(await deliverPendingScheduleNotifications(enqueueScheduleNotifications)).toHaveLength(1);
});

it("the real tick endpoint flushes a recovered recurring occurrence with its original due-time identity", async () => {
  const reminder = await createLocalSchedule({ title: "Recurring recovery", when: "+1m", recurrence: "daily" });
  await fireDueLocalSchedules(reminder.nextFireAtMs + 1);
  const response = await tick();
  const body = await response.json();
  expect(response.status).toBe(200);
  expect(body.fired).toEqual([]);
  expect(body.notifications).toHaveLength(1);
  expect(body.notifications[0].id).toBe(`${reminder.id}:${reminder.nextFireAtMs}`);
  const data = await stored();
  expect(data.items[0].active).toBe(true);
  expect(data.items[0].nextFireAtMs).toBeGreaterThan(reminder.nextFireAtMs);
  expect(data.pendingNotifications).toEqual([]);
});
