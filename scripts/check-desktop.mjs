import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

const { _electron } = await import(process.env.SOLEN_PLAYWRIGHT_MODULE || "playwright");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const desktop = await _electron.launch({
  executablePath: path.join(root, "node_modules/electron/dist/electron.exe"),
  args: ["desktop/main.mjs"],
  cwd: root,
});
let scheduleId;
try {
  const page = await desktop.firstWindow();
  await page.waitForURL("**/assistant");
  await page.getByPlaceholder("Talk to Solen...").waitFor();
  console.log("PASS: Electron loads the chat interface");
  await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  assert.equal(
    await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()),
    false
  );
  await desktop.evaluate(({ app }) => app.emit("activate"));
  assert.equal(
    await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()),
    true
  );
  await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].minimize());
  await desktop.evaluate(({ app }) => app.emit("second-instance"));
  assert.equal(
    await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMinimized()),
    false
  );
  assert.equal(
    await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length),
    1
  );
  console.log("PASS: close hides; activate and second launch restore one window");
  await desktop.evaluate(({ Notification }) => {
    globalThis.testNotifications = [];
    globalThis.shownNotifications = [];
    const show = Notification.prototype.show;
    Notification.prototype.show = function () {
      globalThis.testNotifications.push(this);
      this.on("show", () => globalThis.shownNotifications.push(this.body));
      return show.call(this);
    };
  });
  const title = `Solen desktop verification ${Date.now()}`;
  const response = await fetch("http://localhost:3000/api/schedules", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, when: new Date(Date.now() + 5000).toISOString() }),
  });
  assert.equal(response.status, 201);
  scheduleId = (await response.json()).schedule.id;
  await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  const deadline = Date.now() + 45000;
  let found = false;
  while (Date.now() < deadline) {
    found = await desktop.evaluate(
      (_, expected) => globalThis.shownNotifications.includes(expected),
      title
    );
    if (found) break;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  assert.ok(found, "Reminder must reach Electron while hidden");
  await desktop.evaluate(
    (_, expected) => globalThis.testNotifications.find((n) => n.body === expected).emit("click"),
    title
  );
  assert.equal(
    await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()),
    true
  );
  console.log("PASS: scheduled notification reaches hidden app; click handler reopens it");
  await page.screenshot({ path: path.join(root, "desktop-verification.png") });
} finally {
  if (scheduleId)
    await fetch("http://localhost:3000/api/schedules", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: scheduleId }),
    });
  await desktop.close();
  console.log("Electron exited");
}
