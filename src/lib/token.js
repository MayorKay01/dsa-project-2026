import { createHmac, timingSafeEqual } from "node:crypto";

const TOKEN_LIFETIME_SECONDS = 60 * 60;

function getSecret() {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error(
      "JWT_SECRET must be set and contain at least 32 characters",
    );
  }

  return secret;
}

export function assertTokenConfiguration() {
  getSecret();
}

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function createSignature(input, secret) {
  return createHmac("sha256", secret).update(input).digest("base64url");
}

export function signToken(user) {
  const secret = getSecret();
  const now = Math.floor(Date.now() / 1000);

  const header = {
    alg: "HS256",
    typ: "JWT",
  };

  const payload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    iat: now,
    exp: now + TOKEN_LIFETIME_SECONDS,
  };

  const input = `${encode(header)}.${encode(payload)}`;
  const signature = createSignature(input, secret);

  return `${input}.${signature}`;
}

export function verifyToken(token) {
  if (typeof token !== "string") {
    return null;
  }

  try {
    const parts = token.split(".");

    if (parts.length !== 3) {
      return null;
    }

    const [encodedHeader, encodedPayload, suppliedSignature] = parts;

    const header = JSON.parse(
      Buffer.from(encodedHeader, "base64url").toString("utf8"),
    );

    if (header.alg !== "HS256" || header.typ !== "JWT") {
      return null;
    }

    const secret = getSecret();
    const input = `${encodedHeader}.${encodedPayload}`;
    const expectedSignature = createSignature(input, secret);

    const expectedBuffer = Buffer.from(expectedSignature);
    const suppliedBuffer = Buffer.from(suppliedSignature);

    if (
      expectedBuffer.length !== suppliedBuffer.length ||
      !timingSafeEqual(expectedBuffer, suppliedBuffer)
    ) {
      return null;
    }

    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    );

    const now = Math.floor(Date.now() / 1000);

    if (
      typeof payload.sub !== "string" ||
      typeof payload.role !== "string" ||
      !Number.isInteger(payload.exp) ||
      payload.exp <= now
    ) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}
