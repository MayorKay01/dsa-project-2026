import test from "node:test";
import assert from "node:assert/strict";

import { hashPassword, verifyPassword } from "../src/lib/password.js";

test("hashes a password without storing plaintext", async () => {
  const password = "password123";
  const hash = await hashPassword(password);

  assert.notEqual(hash, password);
  assert.ok(hash.includes(":"));
  assert.equal(await verifyPassword(password, hash), true);
});

test("generates a unique salt for each password hash", async () => {
  const password = "password123";

  const firstHash = await hashPassword(password);
  const secondHash = await hashPassword(password);

  assert.notEqual(firstHash, secondHash);
});

test("rejects an incorrect password", async () => {
  const hash = await hashPassword("password123");

  assert.equal(await verifyPassword("wrongpassword", hash), false);
});

test("rejects passwords shorter than eight characters", async () => {
  await assert.rejects(hashPassword("short"), /at least 8 characters/);
});

test("rejects malformed password hashes", async () => {
  assert.equal(await verifyPassword("password123", ""), false);
  assert.equal(await verifyPassword("password123", "invalid"), false);
  assert.equal(await verifyPassword("password123", "abc:def"), false);
  assert.equal(await verifyPassword("password123", undefined), false);
  assert.equal(await verifyPassword("password123", null), false);
});
