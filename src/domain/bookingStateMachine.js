import { DomainError } from "./errors.js";

export const BOOKING_STATES = Object.freeze([
  "pending",
  "paid",
  "cancelled",
  "refunded",
  "checked_in",
]);

const ALLOWED_TRANSITIONS = Object.freeze({
  pending: ["paid", "cancelled"],
  paid: ["checked_in", "refunded", "cancelled"],
  cancelled: [],
  refunded: [],
  checked_in: [],
});

export function canTransition(from, to) {
  return (
    Object.hasOwn(ALLOWED_TRANSITIONS, from) &&
    ALLOWED_TRANSITIONS[from].includes(to)
  );
}

export function assertTransition(from, to) {
  if (!canTransition(from, to)) {
    throw new DomainError(
      "INVALID_TRANSITION",
      `Booking cannot transition from ${from} to ${to}`,
    );
  }

  return true;
}
