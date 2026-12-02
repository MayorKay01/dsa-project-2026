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

export function addTier(store, eventId, { name, priceCents, capacity }) {
  const event = store.events.get(eventId);

  if (!event) {
    throw new DomainError("NOT_FOUND", "Event not found");
  }

  if (typeof name !== "string" || name.trim() === "") {
    throw new DomainError("VALIDATION", "Tier name is required");
  }

  if (!Number.isSafeInteger(priceCents) || priceCents < 0) {
    throw new DomainError(
      "VALIDATION",
      "Price must be a whole number of cents",
    );
  }

  if (!Number.isSafeInteger(capacity) || capacity < 1) {
    throw new DomainError(
      "VALIDATION",
      "Capacity must be a positive whole number",
    );
  }

  const tier = {
    id: newId(),
    eventId,
    name: name.trim(),
    priceCents,
    capacity,
    sold: 0,
  };

  store.tiers.set(tier.id, tier);
  store.waitlists.set(tier.id, new Queue());
  event.tierIds.push(tier.id);

  return tier;
}

export function bookTickets(store, tierId, quantity, customer) {
  const tier = store.tiers.get(tierId);

  if (!tier) {
    throw new DomainError("NOT_FOUND", "Ticket tier not found");
  }

  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    throw new DomainError(
      "VALIDATION",
      "Quantity must be a positive whole number",
    );
  }

  const available = tier.capacity - tier.sold;

  if (quantity > available) {
    throw new DomainError("SOLD_OUT", "Not enough tickets available", {
      available,
      requested: quantity,
    });
  }

  const booking = {
    id: newId(),
    reference: newReference(),
    tierId,
    customer,
    quantity,
    totalCents: tier.priceCents * quantity,
    status: "confirmed",
  };

  tier.sold += quantity;

  store.bookings.set(booking.id, booking);
  store.bookingsByReference.set(booking.reference, booking.id);

  return booking;
}
