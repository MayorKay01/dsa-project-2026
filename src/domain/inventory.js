import { newId, newReference } from "./ids.js";
import { Queue } from "./waitlistQueue.js";
import { DomainError } from "./errors.js";
import { assertTransition } from "./bookingStateMachine.js";
import { parseIsoDate } from "./dateValidation.js";

export function createStore() {
  return {
    events: new Map(),
    tiers: new Map(),
    bookings: new Map(),
    bookingsByReference: new Map(),
    waitlists: new Map(),
  };
}

function validateDate(value) {
  parseIsoDate(value, "Event date", false);
}

export function createEvent(
  store,
  { title, city, venue = "", startsAt, organizerId = null } = {},
) {
  if (
    typeof title !== "string" ||
    !title.trim() ||
    typeof city !== "string" ||
    !city.trim()
  ) {
    throw new DomainError("VALIDATION", "Title and city are required");
  }

  validateDate(startsAt);

  if (typeof venue !== "string") {
    throw new DomainError("VALIDATION", "Venue must be a string");
  }

  const event = {
    id: newId(),
    title: title.trim(),
    city: city.trim(),
    venue: venue.trim(),
    startsAt,
    status: "draft",
    organizerId,
    tierIds: [],
  };

  store.events.set(event.id, event);

  return event;
}

export function addTier(store, eventId, { name, priceCents, capacity } = {}) {
  const event = store.events.get(eventId);

  if (!event) {
    throw new DomainError("NOT_FOUND", "Event not found");
  }

  if (typeof name !== "string" || !name.trim()) {
    throw new DomainError("VALIDATION", "Tier name is required");
  }

  if (!Number.isSafeInteger(priceCents) || priceCents < 0) {
    throw new DomainError("VALIDATION", "Price must be a whole number");
  }

  if (!Number.isSafeInteger(capacity) || capacity < 1) {
    throw new DomainError("VALIDATION", "Capacity must be a positive integer");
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

export function publishEvent(store, eventId) {
  const event = store.events.get(eventId);

  if (!event) {
    throw new DomainError("NOT_FOUND", "Event not found");
  }

  if (event.tierIds.length === 0) {
    throw new DomainError(
      "INVALID_STATE",
      "An event needs at least one ticket tier before publishing",
    );
  }

  event.status = "published";

  return event;
}

export function unpublishEvent(store, eventId) {
  const event = store.events.get(eventId);

  if (!event) {
    throw new DomainError("NOT_FOUND", "Event not found");
  }

  event.status = "draft";

  return event;
}

export function listEventSummaries(store, { publishedOnly = true } = {}) {
  const summaries = [];

  for (const event of store.events.values()) {
    if (publishedOnly && event.status !== "published") {
      continue;
    }

    const tiers = event.tierIds.map((tierId) => store.tiers.get(tierId));

    summaries.push({
      id: event.id,
      title: event.title,
      city: event.city,
      venue: event.venue,
      startsAt: event.startsAt,
      status: event.status,
      tiers: tiers.map((tier) => ({
        id: tier.id,
        name: tier.name,
        priceCents: tier.priceCents,
        capacity: tier.capacity,
        sold: tier.sold,
      })),
      availableSeats: tiers.reduce(
        (total, tier) => total + tier.capacity - tier.sold,
        0,
      ),
    });
  }

  return summaries;
}

export function bookTickets(
  store,
  tierId,
  quantity,
  customer,
  { createdAt = Date.now(), bookingHoldMs = 15 * 60 * 1000 } = {},
) {
  const tier = store.tiers.get(tierId);

  if (!tier) {
    throw new DomainError("NOT_FOUND", "Ticket tier not found");
  }

  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10) {
    throw new DomainError(
      "VALIDATION",
      "Quantity must be a whole number between 1 and 10",
    );
  }

  const event = store.events.get(tier.eventId);

  if (!event || event.status !== "published") {
    throw new DomainError(
      "INVALID_STATE",
      "Tickets can only be booked for published events",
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
    status: "pending",
    createdAt,
    expiresAt: createdAt + bookingHoldMs,
  };

  tier.sold += quantity;

  store.bookings.set(booking.id, booking);
  store.bookingsByReference.set(booking.reference, booking.id);

  return booking;
}

export function createBookingFromReservedSeats(
  store,
  tierId,
  quantity,
  customer,
  { createdAt = Date.now(), bookingHoldMs = 15 * 60 * 1000 } = {},
) {
  const tier = store.tiers.get(tierId);

  if (!tier) {
    throw new DomainError("NOT_FOUND", "Ticket tier not found");
  }

  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10) {
    throw new DomainError(
      "VALIDATION",
      "Quantity must be a whole number between 1 and 10",
    );
  }

  const event = store.events.get(tier.eventId);

  if (!event || event.status !== "published") {
    throw new DomainError("INVALID_STATE", "Event is not published");
  }

  const booking = {
    id: newId(),
    reference: newReference(),
    tierId,
    customer,
    quantity,
    totalCents: tier.priceCents * quantity,
    status: "pending",
    createdAt,
    expiresAt: createdAt + bookingHoldMs,
  };

  store.bookings.set(booking.id, booking);
  store.bookingsByReference.set(booking.reference, booking.id);

  return booking;
}

export function cancelBooking(
  store,
  bookingId,
  {
    refundCents = null,
    cancellationReason = null,
    cancelledAt = Date.now(),
  } = {},
) {
  const booking = store.bookings.get(bookingId);

  if (!booking) {
    throw new DomainError("NOT_FOUND", "Booking not found");
  }

  if (booking.status === "cancelled") {
    throw new DomainError("ALREADY_CANCELLED", "Booking already cancelled");
  }

  assertTransition(booking.status, "cancelled");

  const tier = store.tiers.get(booking.tierId);

  if (!tier) {
    throw new DomainError("NOT_FOUND", "Ticket tier not found");
  }

  tier.sold -= booking.quantity;
  booking.status = "cancelled";
  booking.refundCents = refundCents;
  booking.refundStatus =
    Number.isSafeInteger(refundCents) && refundCents > 0
      ? "pending"
      : "not_required";
  booking.cancelledAt = cancelledAt;
  booking.cancellationReason = cancellationReason;
  booking.waitlistHandoffStatus = "pending";

  return booking;
}

export function findBookingByReference(store, reference) {
  const bookingId = store.bookingsByReference.get(reference);

  if (!bookingId) {
    return undefined;
  }

  return store.bookings.get(bookingId);
}

function getTier(store, tierId) {
  const tier = store.tiers.get(tierId);

  if (!tier) {
    throw new DomainError("TIER_NOT_FOUND", "Ticket tier not found");
  }

  return tier;
}

function requireQuantity(quantity) {
  if (!Number.isSafeInteger(quantity) || quantity <= 0) {
    throw new DomainError("INVALID_QUANTITY", "Quantity must be positive");
  }
}

function seatsLeft(tier) {
  return tier.capacity - tier.sold;
}

export function joinWaitlist(store, tierId, userId, quantity) {
  const tier = getTier(store, tierId);
  requireQuantity(quantity);

  if (seatsLeft(tier) >= quantity) {
    throw new DomainError("NOT_SOLD_OUT", "Seats are still available");
  }

  const queue = store.waitlists.get(tierId);
  queue.enqueue({ userId, quantity });

  return { position: queue.size };
}
