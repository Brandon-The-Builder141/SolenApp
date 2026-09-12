import assert from "node:assert/strict";
import test from "node:test";
import { createMediaPermissionPolicy } from "./media-permissions.mjs";

const policy = createMediaPermissionPolicy("http://localhost:3000/assistant");

test("allows audio capture from the configured Solen origin", () => {
  assert.equal(
    policy.check("media", "http://localhost:3000", {
      securityOrigin: "http://localhost:3000/",
      mediaType: "audio",
    }),
    true
  );
  assert.equal(
    policy.request("media", {
      securityOrigin: "http://localhost:3000/",
      mediaTypes: ["audio"],
    }),
    true
  );
});

test("rejects video, other permissions, and untrusted origins", () => {
  assert.equal(
    policy.request("media", {
      securityOrigin: "http://localhost:3000/",
      mediaTypes: ["audio", "video"],
    }),
    false
  );
  assert.equal(
    policy.check("media", "https://example.com", {
      securityOrigin: "https://example.com/",
      mediaType: "audio",
    }),
    false
  );
  assert.equal(policy.request("geolocation", { securityOrigin: "http://localhost:3000/" }), false);
});

test("fails closed for malformed origins and incomplete media requests", () => {
  const malformed = createMediaPermissionPolicy("not a URL");
  assert.equal(malformed.check("media", "http://localhost:3000", { mediaType: "audio" }), false);
  assert.equal(policy.request("media", { securityOrigin: "http://localhost:3000/" }), false);
});
