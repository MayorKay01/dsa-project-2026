import { createHmac, timingSafeEqual } from "node:crypto";

const HEADER = Buffer.from(
  JSON.stringify({ alg: "HS256", typ: "JWT" }),
).toString("base64url");
const BOOKING_REFERENCE = /^[A-HJ-NP-Z2-9]{8}$/;

function getSecret() {
  const secret = process.env.TICKET_SIGNING_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error(
      "TICKET_SIGNING_SECRET must be set and contain at least 32 characters",
    );
  }

  return secret;
}

function sign(input, secret) {
  return createHmac("sha256", secret).update(input).digest();
}

function isBase64Url(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]+$/.test(value);
}

export function signTicketToken(reference, { now = Date.now } = {}) {
  if (typeof reference !== "string" || !BOOKING_REFERENCE.test(reference)) {
    throw new TypeError("A valid booking reference is required");
  }

  const issuedAt = Math.floor(now() / 1000);
  if (!Number.isSafeInteger(issuedAt) || issuedAt < 0) {
    throw new TypeError("The issue time must be a non-negative safe integer");
  }

  const secret = getSecret();
  const payload = Buffer.from(
    JSON.stringify({ reference, issuedAt }),
  ).toString("base64url");
  const input = `${HEADER}.${payload}`;
  const signature = sign(input, secret).toString("base64url");

  return `${input}.${signature}`;
}

export function verifyTicketToken(token, { now = Date.now } = {}) {
  try {
    if (typeof token !== "string") return null;

    const parts = token.split(".");
    if (parts.length !== 3) return null;

    const [header, encodedPayload, encodedSignature] = parts;
    if (
      header !== HEADER ||
      !isBase64Url(encodedPayload) ||
      !isBase64Url(encodedSignature)
    ) {
      return null;
    }

    const secret = getSecret();
    const input = `${header}.${encodedPayload}`;
    const expectedSignature = sign(input, secret);
    const suppliedSignature = Buffer.from(encodedSignature, "base64url");

    if (
      suppliedSignature.toString("base64url") !== encodedSignature ||
      suppliedSignature.length !== expectedSignature.length ||
      !timingSafeEqual(suppliedSignature, expectedSignature)
    ) {
      return null;
    }

    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    );
    if (
      payload === null ||
      typeof payload !== "object" ||
      Array.isArray(payload) ||
      Object.keys(payload).length !== 2 ||
      !Object.hasOwn(payload, "reference") ||
      !Object.hasOwn(payload, "issuedAt") ||
      typeof payload.reference !== "string" ||
      !BOOKING_REFERENCE.test(payload.reference) ||
      !Number.isSafeInteger(payload.issuedAt) ||
      payload.issuedAt < 0 ||
      payload.issuedAt > Math.floor(now() / 1000)
    ) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}
