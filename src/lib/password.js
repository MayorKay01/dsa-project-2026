import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCallback);

const SALT_LENGTH = 16;
const KEY_LENGTH = 64;

export async function hashPassword(password) {
  if (typeof password !== "string" || password.length < 8) {
    throw new Error("Password must be at least 8 characters");
  }

  const salt = randomBytes(SALT_LENGTH);

  const derivedKey = await scrypt(password, salt, KEY_LENGTH);

  return `${salt.toString("hex")}:${derivedKey.toString("hex")}`;
}

export async function verifyPassword(password, storedHash) {
  if (typeof password !== "string" || typeof storedHash !== "string") {
    return false;
  }

  const [saltHex, keyHex] = storedHash.split(":");

  if (!saltHex || !keyHex) {
    return false;
  }

  try {
    const salt = Buffer.from(saltHex, "hex");
    const storedKey = Buffer.from(keyHex, "hex");

    if (salt.length !== SALT_LENGTH || storedKey.length !== KEY_LENGTH) {
      return false;
    }

    const derivedKey = await scrypt(password, salt, KEY_LENGTH);

    return timingSafeEqual(storedKey, derivedKey);
  } catch {
    return false;
  }
}
