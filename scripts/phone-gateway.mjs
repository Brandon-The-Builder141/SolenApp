import http from "node:http";
import net from "node:net";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function createPhoneGateway(password, upstreamPort = 3000) {
  if (typeof password !== "string" || password.length < 24) throw new Error("A strong access password is required.");
  const expected = Buffer.from(`Basic ${Buffer.from(`brandon:${password}`).toString("base64")}`);
  const server = http.createServer((req, res) => {
    const supplied = Buffer.from(req.headers.authorization || "");
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      res.writeHead(401, { "WWW-Authenticate": 'Basic realm="Solen private access", charset="UTF-8"', "Cache-Control": "no-store" });
      return res.end("Sign in to access Solen.");
    }
    // Basic credentials are automatically sent by browsers: reject cross-site mutations.
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      let originMatches = false;
      try { originMatches = new URL(req.headers.origin).host === req.headers.host; } catch { /* No browser origin. */ }
      if (!originMatches) { res.writeHead(403); return res.end("Same-origin request required."); }
    }
    if (/^\/api\/(autonomy|schedules)\/tick(?:[?\/]|$)/.test(req.url)) {
      res.writeHead(403); return res.end("Background runners are local only.");
    }
    const headers = { ...req.headers, host: `localhost:${upstreamPort}` };
    delete headers.authorization;
    const upstream = http.request({ hostname: "127.0.0.1", port: upstreamPort, method: req.method, path: req.url, headers }, (response) => {
      res.writeHead(response.statusCode, { ...response.headers, "cache-control": "no-store" });
      response.pipe(res);
    });
    upstream.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end("Solen is not running on this computer."); });
    req.on("aborted", () => upstream.destroy());
    res.on("close", () => upstream.destroy());
    req.pipe(upstream);
  });
  // Turbopack needs its startup socket before hydration. Authenticate upgrades too.
  server.on("upgrade", (req, socket, head) => {
    const supplied = Buffer.from(req.headers.authorization || "");
    let sameOrigin = false;
    try { sameOrigin = new URL(req.headers.origin).host === req.headers.host; } catch { /* Reject missing origins. */ }
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected) || !sameOrigin || !req.url.startsWith("/_next/hmr?")) {
      return socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    }
    const upstream = net.connect(upstreamPort, "127.0.0.1", () => {
      const headers = { ...req.headers, host: `localhost:${upstreamPort}` };
      delete headers.authorization;
      upstream.write(`${req.method} ${req.url} HTTP/1.1\r\n${Object.entries(headers).map(([key, value]) => `${key}: ${value}`).join("\r\n")}\r\n\r\n`);
      if (head.length) upstream.write(head);
      socket.pipe(upstream).pipe(socket);
    });
    upstream.on("error", () => socket.destroy());
    socket.on("error", () => upstream.destroy());
    socket.on("close", () => upstream.destroy());
    upstream.on("close", () => socket.destroy());
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await mkdir(".solen", { recursive: true });
  const file = ".solen/tunnel-access.json";
  let access;
  try { access = JSON.parse(await readFile(file, "utf8")); }
  catch (error) {
    if (error.code !== "ENOENT") throw error;
    access = { username: "brandon", password: randomBytes(24).toString("base64url") };
    await writeFile(file, JSON.stringify(access, null, 2), { flag: "wx", mode: 0o600 });
  }
  createPhoneGateway(access.password).listen(3001, "127.0.0.1", () => console.log("Protected phone gateway listening on 127.0.0.1:3001"));
}
