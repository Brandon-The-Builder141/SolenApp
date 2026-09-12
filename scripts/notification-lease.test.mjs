import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import { withNotificationLease } from "./notification-lease.mjs";
import { deliverQueuedNotifications, readDeliveredIds, saveDeliveredIds } from "./scheduler-delivery.mjs";

test("only one notification worker owns a store and the lease releases normally", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "solen-lease-test-"));
  try {
    let release;
    const held = withNotificationLease(dir, () => new Promise((resolve) => { release = resolve; }));
    while (!release) await new Promise((resolve) => setTimeout(resolve, 1));
    assert.equal(await withNotificationLease(dir, async () => {}), false);
    release();
    assert.equal(await held, true);
    assert.equal(await withNotificationLease(dir, async () => {}), true);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("the operating system releases the lease when its worker crashes", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "solen-lease-crash-"));
  const moduleUrl = pathToFileURL(path.resolve("scripts/notification-lease.mjs")).href;
  const source = `import { withNotificationLease } from ${JSON.stringify(moduleUrl)}; await withNotificationLease(${JSON.stringify(dir)}, async () => { console.log("ACQUIRED"); await new Promise(() => {}); });`;
  const child = spawn(process.execPath, ["--input-type=module", "-e", source], { stdio: ["ignore", "pipe", "inherit"] });
  try {
    await new Promise((resolve, reject) => {
      child.stdout.setEncoding("utf8");
      child.stdout.once("data", (chunk) => chunk.includes("ACQUIRED") ? resolve() : reject(new Error(`Unexpected child output: ${chunk}`)));
      child.once("error", reject);
    });
    assert.equal(await withNotificationLease(dir, async () => {}), false);
    child.kill();
    await new Promise((resolve) => child.once("exit", resolve));
    assert.equal(await withNotificationLease(dir, async () => {}), true);
  } finally {
    if (!child.killed) child.kill();
    await rm(dir, { recursive: true, force: true });
  }
});

test("competing runners share one ledger and display an occurrence once", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "solen-lease-delivery-"));
  try {
    const ledger = path.join(dir, "native-delivered.json");
    const notification = { id: "shared:100", title: "Shared", firedAtMs: 100, readAtMs: null };
    let shown = 0;
    let releaseDisplay;
    const run = () => withNotificationLease(dir, async () => {
      const delivered = await readDeliveredIds(ledger);
      await deliverQueuedNotifications({ notifications: [notification], delivered, startedAt: 200,
        show: async () => { shown++; await new Promise((resolve) => { releaseDisplay = resolve; }); },
        save: (ids) => saveDeliveredIds(ledger, ids), onError: (error) => { throw error; } });
    });
    const first = run();
    while (!releaseDisplay) await new Promise((resolve) => setTimeout(resolve, 1));
    assert.equal(await run(), false);
    releaseDisplay();
    assert.equal(await first, true);
    // The other runner's next poll acquires the lease but the shared ledger suppresses replay.
    assert.equal(await withNotificationLease(dir, async () => {
      const delivered = await readDeliveredIds(ledger);
      await deliverQueuedNotifications({ notifications: [notification], delivered, startedAt: 200,
        show: async () => { shown++; }, save: (ids) => saveDeliveredIds(ledger, ids),
        onError: (error) => { throw error; } });
    }), true);
    assert.equal(shown, 1);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
