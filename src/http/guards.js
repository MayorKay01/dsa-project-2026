import { verifyToken } from "../lib/token.js";
import { DomainError } from "../domain/errors.js";

export function requireUser(request) {
  const authorization = request.headers.authorization;

  if (
    typeof authorization !== "string" ||
    !authorization.startsWith("Bearer ")
  ) {
    throw new DomainError(
      "UNAUTHENTICATED",
      "A valid authentication token is required",
    );
  }

  const token = authorization.slice(7).trim();
  const payload = verifyToken(token);

  if (!payload) {
    throw new DomainError(
      "UNAUTHENTICATED",
      "Authentication token is invalid or expired",
    );
  }

  request.user = {
    id: payload.sub,
    email: payload.email,
    role: payload.role,
  };

  return request.user;
}

export function requireRole(request, allowedRoles) {
  const user = requireUser(request);

  if (!allowedRoles.includes(user.role)) {
    throw new DomainError(
      "FORBIDDEN",
      "You do not have permission to perform this action",
    );
  }

  return user;
}
