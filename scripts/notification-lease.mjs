import net from "node:net";
import { createHash } from "node:crypto";
import { realpath } from "node:fs/promises";

// The kernel releases this loopback listener on process exit, including abrupt termination.
// A port collision fails closed: it must never authorize a second delivery worker.
export async function withNotificationLease(directory, task) {
  let canonical = await realpath(directory);
  if (process.platform === "win32") canonical = canonical.toLowerCase();
  const port = 40000 + createHash("sha256").update(canonical).digest().readUInt16BE(0) % 20000;
  const server = net.createServer((socket) => socket.destroy());
  const acquired = await new Promise((resolve, reject) => {
    server.once("error", (error) => error.code === "EADDRINUSE" ? resolve(false) : reject(error));
    server.listen({ port, host: "127.0.0.1", exclusive: true }, () => resolve(true));
  });
  if (!acquired) return false;
  try { await task(); return true; } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}
