import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { deliverQueuedNotifications, readDeliveredIds, saveDeliveredIds, mergeLegacyDeliveredIds } from "./scheduler-delivery.mjs";

const recovered = { id: "reminder:100", title: "Recovered reminder", firedAtMs: 100, readAtMs: null };

test("delivers recovered queue entries and retains deduplication across restart", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "solen-delivery-test-"));
  try {
    const file = path.join(dir, "delivered.json");
    let calls = 0;
    const options = { notifications: [recovered], startedAt: 200, show: async () => { calls++; }, save: (ids) => saveDeliveredIds(file, ids), onError: (error) => { throw error; } };
    await deliverQueuedNotifications({ ...options, delivered: await readDeliveredIds(file) });
    await deliverQueuedNotifications({ ...options, delivered: await readDeliveredIds(file) });
    assert.equal(calls, 1);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("notification failure remains eligible for retry", async () => {
  const delivered = new Set();
  let attempts = 0;
  let failures = 0;
  const options = { notifications: [recovered], delivered, startedAt: 200,
    show: async () => { if (++attempts === 1) throw new Error("Windows failed"); },
    save: async () => {}, onError: () => { failures++; } };
  await deliverQueuedNotifications(options);
  assert.equal(delivered.size, 0);
  await deliverQueuedNotifications(options);
  assert.equal(delivered.size, 1);
  assert.equal(failures, 1);
});

test("does not replay old reminders already read before runner startup", async () => {
  let calls = 0;
  await deliverQueuedNotifications({ notifications: [{ ...recovered, readAtMs: 150 }], delivered: new Set(), startedAt: 200,
    show: async () => { calls++; }, save: async () => {}, onError: () => {} });
  assert.equal(calls, 0);
});

test("invalid legacy history does not block the canonical delivery ledger", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "solen-legacy-test-"));
  try {
    const invalid = path.join(dir, "legacy.json");
    await import("node:fs/promises").then(({ writeFile }) => writeFile(invalid, "{broken"));
    const errors = [];
    const delivered = new Set(["canonical"]);
    await mergeLegacyDeliveredIds(delivered, [invalid, path.join(dir, "missing.json")], (error) => errors.push(error));
    assert.deepEqual([...delivered], ["canonical"]);
    assert.equal(errors.length, 1);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
