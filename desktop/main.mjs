import { app, BrowserWindow, Menu, Tray, Notification, nativeImage, shell } from "electron";
import { readFile } from "node:fs/promises";
import {
  readDeliveredIds,
  saveDeliveredIds,
  deliverQueuedNotifications,
  mergeLegacyDeliveredIds,
} from "../scripts/scheduler-delivery.mjs";
import { withNotificationLease } from "../scripts/notification-lease.mjs";
import { createMediaPermissionPolicy } from "./media-permissions.mjs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const appUrl = process.env.SOLEN_APP_URL || "http://localhost:3000/assistant";
const desktopDir = path.dirname(fileURLToPath(import.meta.url));
const iconPath = path.join(desktopDir, "..", "public", "solen-icon.ico");

let mainWindow = null;
let tray = null;
let quitting = false;
let reminderTimer;
let autonomyTimer;
let observingAutonomy = false;

async function pollAutonomy() {
  if (observingAutonomy || quitting) return;
  observingAutonomy = true;
  try {
    const response = await fetch(new URL("/api/autonomy/tick", appUrl), {
      method: "POST",
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) console.error(`[Solen] Autonomy observation failed: ${response.status}`);
  } catch (error) {
    console.error("[Solen] Autonomy observation:", error.message);
  } finally {
    observingAutonomy = false;
  }
}
let polling = false;
const activeNotifications = new Set();
const startedAt = Date.now();
const hasLock = app.requestSingleInstanceLock();
if (!hasLock) app.quit();

async function pollReminders() {
  if (polling || quitting) return;
  polling = true;
  try {
    const response = await fetch(new URL("/api/schedules/tick", appUrl), {
      method: "POST",
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`Scheduler returned ${response.status}`);
    const storeDir = process.env.SOLEN_SCHEDULE_STORE_DIR || path.join(desktopDir, "..", ".solen");
    if (!Notification.isSupported()) return;
    const acquired = await withNotificationLease(storeDir, async () => {
      const deliveryFile = path.join(storeDir, "native-delivered.json");
      const delivered = await readDeliveredIds(deliveryFile);
      await mergeLegacyDeliveredIds(
        delivered,
        [
          path.join(app.getPath("userData"), "solen-delivered.json"),
          path.join(storeDir, "scheduler-delivered.json"),
        ],
        (error, file) =>
          console.error(`[Solen] Ignoring invalid legacy delivery history ${file}:`, error.message)
      );
      await saveDeliveredIds(deliveryFile, delivered);
      const queue = JSON.parse(
        await readFile(path.join(storeDir, "schedule-notifications.json"), "utf8").catch(
          (error) => {
            if (error.code === "ENOENT") return '{"notifications":[]}';
            throw error;
          }
        )
      );
      if (!Array.isArray(queue.notifications)) throw new Error("Invalid reminder queue");
      await deliverQueuedNotifications({
        notifications: queue.notifications,
        delivered,
        startedAt,
        show: showNativeReminder,
        save: (ids) => saveDeliveredIds(deliveryFile, ids),
        onError: (error) => console.error("[Solen] Notification will retry:", error.message),
      });
    });
    if (!acquired) console.log("[Solen] Native delivery lock busy; retry next tick.");
  } catch (error) {
    console.error("[Solen] Reminder check:", error.message);
  } finally {
    polling = false;
  }
}

function showNativeReminder(title, body) {
  return new Promise((resolve, reject) => {
    const notification = new Notification({ title, body, icon: iconPath });
    activeNotifications.add(notification);
    const timeout = setTimeout(() => {
      notification.close();
      activeNotifications.delete(notification);
      reject(new Error("Notification show timed out"));
    }, 10000);
    notification.once("show", () => {
      clearTimeout(timeout);
      resolve();
    });
    notification.once("failed", (_, error) => {
      clearTimeout(timeout);
      activeNotifications.delete(notification);
      reject(new Error(error));
    });
    notification.on("click", showMainWindow);
    notification.on("close", () => activeNotifications.delete(notification));
    notification.show();
  });
}

function createTrayImage() {
  const image = nativeImage.createFromPath(iconPath);
  return image.isEmpty() ? nativeImage.createEmpty() : image.resize({ width: 32, height: 32 });
}

function showMainWindow() {
  if (!mainWindow) createMainWindow();
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 420,
    minHeight: 640,
    title: "Solen",
    icon: iconPath,
    backgroundColor: "#050609",
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const mediaPermissions = createMediaPermissionPolicy(appUrl);
  const electronSession = mainWindow.webContents.session;
  electronSession.setPermissionCheckHandler(
    (webContents, permission, requestingOrigin, details) => {
      if (webContents && webContents !== mainWindow?.webContents) return false;
      return mediaPermissions.check(permission, requestingOrigin, details);
    }
  );
  electronSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    const isMainWindow = webContents === mainWindow?.webContents;
    callback(isMainWindow && mediaPermissions.request(permission, details));
  });

  mainWindow.loadURL(appUrl).catch(() => {});
  mainWindow.webContents.on("did-fail-load", (_, code, description, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return;
    console.error(`[Solen] Page load failed: ${description}`);
    setTimeout(() => {
      if (!quitting && mainWindow && !mainWindow.isDestroyed())
        mainWindow.loadURL(appUrl).catch(() => {});
    }, 2000);
  });
  mainWindow.once("ready-to-show", () => mainWindow?.show());

  mainWindow.on("close", (event) => {
    if (!quitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
}

function createTray() {
  tray = new Tray(createTrayImage());
  tray.setToolTip("Solen");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Open Solen", click: showMainWindow },
      { type: "separator" },
      {
        label: "Quit",
        click: () => {
          app.quit();
        },
      },
    ])
  );
  tray.on("click", showMainWindow);
}

if (hasLock)
  app.whenReady().then(async () => {
    app.setAppUserModelId("Solen");
    createTray();
    createMainWindow();
    void pollReminders();
    reminderTimer = setInterval(() => void pollReminders(), 15000);
    void pollAutonomy();
    autonomyTimer = setInterval(() => void pollAutonomy(), 3 * 60 * 1000);

    app.on("activate", showMainWindow);
  });

app.on("second-instance", () => {
  if (app.isReady()) showMainWindow();
});
app.on("before-quit", () => {
  quitting = true;
  clearInterval(reminderTimer);
  clearInterval(autonomyTimer);
  tray?.destroy();
});
app.on("window-all-closed", () => {});
