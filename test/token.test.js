import test from "node:test";
import assert from "node:assert/strict";

import { signToken, verifyToken } from "../src/lib/token.js";

process.env.JWT_SECRET = "test-only-secret-key-for-build-seven-tests";

const user = {
  id: "user-123",
  email: "user@example.com",
  role: "attendee",
};

function decodePayload(token) {
  const [, payload] = token.split(".");
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
}

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

test("creates and verifies a valid token", () => {
  const token = signToken(user);
  const payload = verifyToken(token);

  assert.ok(payload);
  assert.equal(payload.sub, user.id);
  assert.equal(payload.email, user.email);
  assert.equal(payload.role, user.role);
});

test("rejects a token signed with another secret", () => {
  const token = signToken(user);
  const originalSecret = process.env.JWT_SECRET;

  process.env.JWT_SECRET = "another-test-secret-key-that-is-long-enough";

  try {
    assert.equal(verifyToken(token), null);
  } finally {
    process.env.JWT_SECRET = originalSecret;
  }
});

test("rejects a modified token payload", () => {
  const token = signToken(user);
  const [header, payload] = token.split(".");
  const decoded = decodePayload(token);

  decoded.role = "organizer";

  const modifiedPayload = encode(decoded);
  const modifiedToken = `${header}.${modifiedPayload}.${token.split(".")[2]}`;

  assert.equal(verifyToken(modifiedToken), null);
});

test("rejects an algorithm none token", () => {
  const token = signToken(user);
  const [, payload] = token.split(".");

  const header = encode({ alg: "none", typ: "JWT" });
  const forgedToken = `${header}.${payload}.`;

  assert.equal(verifyToken(forgedToken), null);
});

test("rejects tokens after their actual expiry", (t) => {
  t.mock.timers.enable({
    apis: ["Date"],
    now: new Date("2026-12-07T00:00:00.000Z"),
  });

  const token = signToken(user);

  // Advance the clock by the token's one-hour lifetime.
  t.mock.timers.tick(60 * 60 * 1000);

  assert.equal(verifyToken(token), null);
});

test("rejects malformed tokens", () => {
  assert.equal(verifyToken("invalid-token"), null);
  assert.equal(verifyToken(""), null);
  assert.equal(verifyToken(null), null);
  assert.equal(verifyToken(undefined), null);
});
