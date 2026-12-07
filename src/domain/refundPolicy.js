import { DomainError } from "./errors.js";

export function calculateRefund({ amountCents, startsAt, now }) {
  if (
    !Number.isSafeInteger(amountCents) ||
    amountCents < 0 ||
    !Number.isFinite(now)
  ) {
    throw new DomainError("VALIDATION", "Invalid refund details");
  }

  const startTime = Date.parse(startsAt);

  if (!Number.isFinite(startTime)) {
    throw new DomainError("VALIDATION", "Invalid event start date");
  }

  const timeUntilEvent = startTime - now;
  const DAY = 24 * 60 * 60 * 1000;

  if (timeUntilEvent <= 0) {
    throw new DomainError("EVENT_STARTED", "The event has already started");
  }

  if (timeUntilEvent >= 7 * DAY) {
    return amountCents;
  }

  if (timeUntilEvent >= 2 * DAY) {
    return Math.floor(amountCents * 0.5);
  }

  return 0;
}
