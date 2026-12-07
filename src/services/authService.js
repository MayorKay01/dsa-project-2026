import { hashPassword, verifyPassword } from "../lib/password.js";
import { signToken } from "../lib/token.js";
import { DomainError } from "../domain/errors.js";

const VALID_ROLES = ["attendee", "organizer", "staff"];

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
      if (
        typeof email !== "string" ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
        typeof password !== "string" ||
        password.length < 8
      ) {
        throw new DomainError(
          "VALIDATION",
          "A valid email and password of at least 8 characters are required",
        );
      }

      if (!VALID_ROLES.includes(role)) {
        throw new DomainError("VALIDATION", "Invalid account role");
      }

      const normalizedEmail = email.trim().toLowerCase();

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
