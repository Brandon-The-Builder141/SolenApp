import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { readDeliveredIds, saveDeliveredIds, deliverQueuedNotifications, mergeLegacyDeliveredIds } from "./scheduler-delivery.mjs";
import { withNotificationLease } from "./notification-lease.mjs";

const baseUrl = process.env.SOLEN_APP_URL || "http://localhost:3000";
const intervalMs = Number(process.env.SOLEN_SCHEDULER_INTERVAL_MS || 30_000);
if (!Number.isFinite(intervalMs) || intervalMs < 1000) throw new Error("Scheduler interval must be at least 1000ms");
const notificationsEnabled = process.env.SOLEN_DESKTOP_NOTIFICATIONS !== "false";
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const toastScript = path.join(scriptDir, "windows-toast.ps1");
const storeDir = process.env.SOLEN_SCHEDULE_STORE_DIR || path.join(scriptDir, "..", ".solen");
const deliveryFile = path.join(storeDir, "native-delivered.json");
const startedAt = Date.now();

let running = false;

async function tick() {
  if (running) return;
  running = true;

  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/api/schedules/tick`, {
      method: "POST",
      signal: AbortSignal.timeout(10000),
    });
    const data = await response.json().catch(() => ({}));
    const fired = Array.isArray(data.fired) ? data.fired : [];

    if (!response.ok) {
      console.error(`[solen-scheduler] tick failed: ${response.status}`);
      return;
    }

    if (fired.length > 0) {
      console.log(
        `[solen-scheduler] fired ${fired.length} reminder${fired.length === 1 ? "" : "s"}: ${fired
          .map((item) => item.title)
          .join(", ")}`
      );
    }
    await notifyQueuedReminders();
  } catch (error) {
    console.error(
      `[solen-scheduler] could not reach ${baseUrl}: ${
        error instanceof Error ? error.message : "unknown error"
      }`
    );
  } finally {
    running = false;
  }
}

async function notifyQueuedReminders() {
  if (!notificationsEnabled || process.platform !== "win32") return;
  const acquired = await withNotificationLease(storeDir, notifyWhileOwner);
  if (!acquired) console.log("[solen-scheduler] another native delivery worker owns the local lock; retry next tick");
}

async function notifyWhileOwner() {
  const delivered = await readDeliveredIds(deliveryFile);
  await mergeLegacyDeliveredIds(delivered, [path.join(storeDir, "scheduler-delivered.json")],
    (error) => console.error(`[solen-scheduler] ignoring invalid legacy delivery history: ${error.message}`));
  const raw = await readFile(path.join(storeDir, "schedule-notifications.json"), "utf8").catch((error) => {
    if (error.code === "ENOENT") return '{"notifications":[]}';
    throw error;
  });
  const queue = JSON.parse(raw);
  if (!Array.isArray(queue.notifications)) throw new Error("Invalid reminder queue");
  await deliverQueuedNotifications({
    notifications: queue.notifications, delivered, startedAt,
    show: showWindowsNotification,
    save: (ids) => saveDeliveredIds(deliveryFile, ids),
    onError: (error) => console.error(`[solen-scheduler] delivery will retry: ${error.message}`),
  });
}

function showWindowsNotification(title, message) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      "powershell.exe",
      [
        "-NoProfile",
        "-ExecutionPolicy",
        "Bypass",
        "-File",
        toastScript,
        "-Title",
        title,
        "-Message",
        String(message).slice(0, 240),
      ],
      {
        windowsHide: true,
        stdio: "ignore",
      }
    );
    const timeout = setTimeout(() => {
      child.kill();
      reject(new Error("Desktop notification timed out"));
    }, 15000);

    child.on("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });
    child.on("exit", (code) => {
      clearTimeout(timeout);
      if (code !== 0) reject(new Error(`Desktop notification exited with code ${code}`));
      else resolve();
    });
  });
}

console.log(`[solen-scheduler] watching ${baseUrl} every ${intervalMs}ms`);
void tick();
const timer = setInterval(() => void tick(), intervalMs);

function stop() {
  clearInterval(timer);
  console.log("[solen-scheduler] stopped");
  process.exit(0);
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
