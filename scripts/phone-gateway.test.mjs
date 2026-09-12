import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import { createPhoneGateway } from "./phone-gateway.mjs";

test("phone gateway protects reads, writes, and local runners", async () => {
  const upstream = http.createServer((req, res) => res.end(JSON.stringify({ authorization: req.headers.authorization ?? null })));
  await new Promise((resolve) => upstream.listen(0, "127.0.0.1", resolve));
  const password = "test-password-with-at-least-24-characters";
  const gateway = createPhoneGateway(password, upstream.address().port);
  await new Promise((resolve) => gateway.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${gateway.address().port}`;
  const headers = { authorization: `Basic ${Buffer.from(`brandon:${password}`).toString("base64")}` };
  try {
    assert.equal((await fetch(url)).status, 401);
    assert.equal((await fetch(url, { headers: { authorization: "Basic wrong" } })).status, 401);
    assert.deepEqual(await (await fetch(url, { headers })).json(), { authorization: null });
    assert.equal((await fetch(url, { method: "POST", headers })).status, 403);
    assert.equal((await fetch(url, { method: "POST", headers: { ...headers, origin: "https://evil.example" } })).status, 403);
    assert.equal((await fetch(url, { method: "POST", headers: { ...headers, origin: url } })).status, 200);
    assert.equal((await fetch(`${url}/api/schedules/tick`, { method: "POST", headers: { ...headers, origin: url } })).status, 403);
  } finally {
    await Promise.all([new Promise((resolve) => gateway.close(resolve)), new Promise((resolve) => upstream.close(resolve))]);
  }
});

test("development sockets require credentials and a matching origin", async () => {
  const upstream = http.createServer();
  upstream.on("upgrade", (req, socket) => {
    assert.equal(req.headers.authorization, undefined);
    socket.end("HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n");
  });
  await new Promise((resolve) => upstream.listen(0, "127.0.0.1", resolve));
  const password = "test-password-with-at-least-24-characters";
  const gateway = createPhoneGateway(password, upstream.address().port);
  await new Promise((resolve) => gateway.listen(0, "127.0.0.1", resolve));
  const host = `127.0.0.1:${gateway.address().port}`;
  const auth = `Authorization: Basic ${Buffer.from(`brandon:${password}`).toString("base64")}\r\n`;
  const upgrade = (credentials, origin) => new Promise((resolve, reject) => {
    const socket = net.connect(gateway.address().port, "127.0.0.1", () => {
      socket.write(`GET /_next/hmr?id=test HTTP/1.1\r\nHost: ${host}\r\nOrigin: ${origin}\r\n${credentials}Connection: Upgrade\r\nUpgrade: websocket\r\n\r\n`);
    });
    socket.setTimeout(3000, () => socket.destroy(new Error("Upgrade timed out")));
    socket.on("error", reject);
    socket.once("data", (data) => { resolve(data.toString()); socket.destroy(); });
  });
  try {
    assert.match(await upgrade("", `http://${host}`), /403 Forbidden/);
    assert.match(await upgrade(auth, "https://evil.example"), /403 Forbidden/);
    assert.match(await upgrade(auth, `http://${host}`), /101 Switching Protocols/);
  } finally {
    await Promise.all([new Promise((resolve) => gateway.close(resolve)), new Promise((resolve) => upstream.close(resolve))]);
  }
});
