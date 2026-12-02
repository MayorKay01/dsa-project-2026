import { newId, newReference } from "./ids.js";
import { Queue } from "./waitlistQueue.js";
import { DomainError } from "./errors.js";

export function createStore() {
  return {
    events: new Map(),
    tiers: new Map(),
    bookings: new Map(),
    bookingsByReference: new Map(),
    waitlists: new Map(),
  };
}

export function createEvent(store, { title, city, venue = "", startsAt }) {
  if (!title || !city || !startsAt) {
    throw new DomainError(
      "VALIDATION",
      "Title, city and start date are required",
    );
  }

  const event = {
    id: newId(),
    title,
    city,
    venue,
    startsAt,
    tierIds: [],
  };

  store.events.set(event.id, event);

  return event;
}
