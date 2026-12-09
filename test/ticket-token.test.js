import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";

import {
  signTicketToken,
  verifyTicketToken,
} from "../src/lib/ticketToken.js";

const SECRET = "test-only-ticket-signing-secret-32";
const REFERENCE = "ABCD2345";
const NOW = Date.parse("2026-12-09T00:00:00.000Z");

const originalTicketSecret = process.env.TICKET_SIGNING_SECRET;
const originalLoginSecret = process.env.JWT_SECRET;
process.env.TICKET_SIGNING_SECRET = SECRET;
process.env.JWT_SECRET = "separate-login-token-secret-for-tests";

test.after(() => {
  if (originalTicketSecret === undefined) {
    delete process.env.TICKET_SIGNING_SECRET;
  } else {
    process.env.TICKET_SIGNING_SECRET = originalTicketSecret;
  }

  if (originalLoginSecret === undefined) {
    delete process.env.JWT_SECRET;
  } else {
    process.env.JWT_SECRET = originalLoginSecret;
  }
});

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function decodePayload(token) {
  const [, payload] = token.split(".");
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
}

test("signs and verifies a ticket token with only reference and issue time", () => {
  const token = signTicketToken(REFERENCE, { now: () => NOW });
  const payload = verifyTicketToken(token, { now: () => NOW });

  assert.deepEqual(payload, {
    reference: REFERENCE,
    issuedAt: Math.floor(NOW / 1000),
  });
  assert.deepEqual(Object.keys(decodePayload(token)).sort(), [
    "issuedAt",
    "reference",
  ]);
});

test("rejects a token with a modified payload", () => {
  const token = signTicketToken(REFERENCE, { now: () => NOW });
  const [header, , signature] = token.split(".");
  const modifiedPayload = encode({
    reference: "EFGH2345",
    issuedAt: Math.floor(NOW / 1000),
  });

  assert.equal(
    verifyTicketToken(`${header}.${modifiedPayload}.${signature}`, {
      now: () => NOW,
    }),
    null,
  );
});

test("rejects a token with a modified signature", () => {
  const token = signTicketToken(REFERENCE, { now: () => NOW });
  const [header, payload, signature] = token.split(".");
  const modifiedSignature = `${signature.slice(0, -1)}${
    signature.endsWith("A") ? "B" : "A"
  }`;

  assert.equal(
    verifyTicketToken(`${header}.${payload}.${modifiedSignature}`, {
      now: () => NOW,
    }),
    null,
  );
});

test("requires its own secret and never falls back to the login-token secret", () => {
  const validToken = signTicketToken(REFERENCE, { now: () => NOW });
  delete process.env.TICKET_SIGNING_SECRET;

  assert.throws(() => signTicketToken(REFERENCE), /TICKET_SIGNING_SECRET/);
  assert.equal(
    verifyTicketToken(validToken, { now: () => NOW }),
    null,
  );

  process.env.TICKET_SIGNING_SECRET = SECRET;
});

test("rejects malformed tokens", () => {
  for (const token of [
    "",
    "not-a-token",
    "a.b",
    "a.b.c.d",
    null,
    undefined,
  ]) {
    assert.equal(verifyTicketToken(token), null);
  }
});

test("rejects invalid booking references and issue times", () => {
  assert.throws(() => signTicketToken("not-a-reference"), /booking reference/);

  const header = Buffer.from(
    JSON.stringify({ alg: "HS256", typ: "JWT" }),
  ).toString("base64url");
  const makeSignedToken = (payload) => {
    const encodedPayload = encode(payload);
    const input = `${header}.${encodedPayload}`;
    const signature = createHmac("sha256", SECRET)
      .update(input)
      .digest("base64url");
    return `${input}.${signature}`;
  };

  assert.equal(
    verifyTicketToken(
      makeSignedToken({
        reference: "INVALID!",
        issuedAt: Math.floor(NOW / 1000),
      }),
      { now: () => NOW },
    ),
    null,
  );
  assert.equal(
    verifyTicketToken(
      makeSignedToken({ reference: REFERENCE, issuedAt: -1 }),
      { now: () => NOW },
    ),
    null,
  );
  assert.equal(
    verifyTicketToken(
      makeSignedToken({
        reference: REFERENCE,
        issuedAt: Math.floor(NOW / 1000) + 1,
      }),
      { now: () => NOW },
    ),
    null,
  );
});
