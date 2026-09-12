import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { probeSolen, waitForSolen } from "./wait-for-solen.mjs";

test("startup rejects incomplete routes, then accepts a ready server without creating reminders", async () => {
  let voiceReady = false;
  let schedulesReady = true;
  const methods = [];
  const server = http.createServer((req, res) => {
    methods.push(req.method);
    if (req.url === "/assistant") return res.end("Solen");
    if (req.url === "/api/schedules")
      return res.end(JSON.stringify(schedulesReady ? { schedules: [] } : {}));
    if (req.url === "/api/voice/transcribe" && voiceReady) {
      res.writeHead(204, { Allow: "POST, OPTIONS" });
      return res.end();
    }
    res.writeHead(404);
    res.end();
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await assert.rejects(waitForSolen(base, 0), /voice route/);
    voiceReady = true;
    await probeSolen(base);
    schedulesReady = false;
    await assert.rejects(probeSolen(base), /schedules/);
    assert.ok(methods.every((method) => method === "GET" || method === "OPTIONS"));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
