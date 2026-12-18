import { hashPassword, verifyPassword } from "../lib/password.js";
import { assertTokenConfiguration, signToken } from "../lib/token.js";
import { DomainError } from "../domain/errors.js";

const SIGNUP_ROLES = ["attendee", "organizer"];
const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 1024;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeAccountEmail(email) {
  if (typeof email !== "string") {
    throw new DomainError("VALIDATION", "A valid email is required");
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (
    normalizedEmail.length > 254 ||
    !EMAIL_PATTERN.test(normalizedEmail)
  ) {
    throw new DomainError("VALIDATION", "A valid email is required");
  }

  return normalizedEmail;
}

export function validateAccountPassword(password) {
  if (
    typeof password !== "string" ||
    password.length < MIN_PASSWORD_LENGTH ||
    password.length > MAX_PASSWORD_LENGTH
  ) {
    throw new DomainError(
      "VALIDATION",
      `Password must be between ${MIN_PASSWORD_LENGTH} and ${MAX_PASSWORD_LENGTH} characters`,
    );
  }
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

export function createAuthService(repository) {
  return {
    async signup({ name, email, password, role = "attendee" } = {}) {
      const normalizedEmail = normalizeAccountEmail(email);
      validateAccountPassword(password);
      assertTokenConfiguration();

      if (!SIGNUP_ROLES.includes(role)) {
        throw new DomainError("VALIDATION", "Invalid account role");
      }

      const existingUser = await repository.getUserByEmail(normalizedEmail);

      if (existingUser) {
        throw new DomainError("EMAIL_TAKEN", "Email is already registered");
      }

      const safeName =
        typeof name === "string" && name.trim()
          ? name.trim()
          : normalizedEmail.split("@")[0];

      const passwordHash = await hashPassword(password);

      const user = await repository.createUser({
        name: safeName,
        email: normalizedEmail,
        passwordHash,
        role,
      });

      return {
        user: publicUser(user),
        token: signToken(user),
      };
    },

    async provisionStaff({ name, email, password } = {}) {
      const normalizedEmail = normalizeAccountEmail(email);
      validateAccountPassword(password);

      const existingUser = await repository.getUserByEmail(normalizedEmail);
      if (existingUser) {
        throw new DomainError("EMAIL_TAKEN", "Email is already registered");
      }

      const safeName =
        typeof name === "string" && name.trim()
          ? name.trim()
          : normalizedEmail.split("@")[0];

      const passwordHash = await hashPassword(password);
      const user = await repository.createUser({
        name: safeName,
        email: normalizedEmail,
        passwordHash,
        role: "staff",
      });

      return publicUser(user);
    },

    async login({ email, password } = {}) {
      if (typeof email !== "string" || typeof password !== "string") {
        throw new DomainError(
          "INVALID_CREDENTIALS",
          "Email or password is incorrect",
        );
      }

      const user = await repository.getUserByEmail(email);

      if (
        !user ||
        !user.passwordHash ||
        !(await verifyPassword(password, user.passwordHash))
      ) {
        throw new DomainError(
          "INVALID_CREDENTIALS",
          "Email or password is incorrect",
        );
      }

      return {
        user: publicUser(user),
        token: signToken(user),
      };
    },

    async getCurrentUser(userId) {
      const user = await repository.getUserById(userId);

      if (!user) {
        throw new DomainError("UNAUTHENTICATED", "User no longer exists");
      }

      return publicUser(user);
    },
  };
}
