import {
  createStore,
  createEvent,
  addTier,
  publishEvent,
  unpublishEvent,
  listEventSummaries,
  bookTickets,
  createBookingFromReservedSeats,
  cancelBooking,
  findBookingByReference,
} from "../domain/inventory.js";
import { newId } from "../domain/ids.js";
import { DomainError } from "../domain/errors.js";
import { config } from "../config.js";
import { createClock } from "../lib/clock.js";

export function createMemoryRepository({
  clock = createClock(),
  bookingHoldMs = config.bookingHoldMs,
} = {}) {
  const store = createStore();
  const users = new Map();
  const waitlistEntries = new Map();
  return {
    async createUser({ name, email, passwordHash, role = "attendee" }) {
      const normalizedEmail = email.trim().toLowerCase();

      const existingUser = [...users.values()].find(
        (user) => user.email === normalizedEmail,
      );

      if (existingUser) {
        throw new DomainError("EMAIL_TAKEN", "Email is already registered");
      }

      const user = {
        id: newId(),
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        role,
      };

      users.set(user.id, user);
      return user;
    },

    async getUserByEmail(email) {
      const normalizedEmail = email.trim().toLowerCase();

      return (
        [...users.values()].find((user) => user.email === normalizedEmail) ??
        null
      );
    },

    async getUserById(userId) {
      return users.get(userId) ?? null;
    },

    async createEvent(input, organizerId = null) {
      return createEvent(store, { ...input, organizerId });
    },

    async getEventById(eventId) {
      return store.events.get(eventId) ?? null;
    },

    async addTier(eventId, input, organizerId = null) {
      const event = store.events.get(eventId);

      if (!event) {
        throw new DomainError("NOT_FOUND", "Event not found");
      }

      if (organizerId && event.organizerId !== organizerId) {
        throw new DomainError("FORBIDDEN", "You do not own this event");
      }

      return addTier(store, eventId, input);
    },
    async getTierById(tierId) {
      return store.tiers.get(tierId) ?? null;
    },

    async publishEvent(eventId, organizerId = null) {
      const event = store.events.get(eventId);

      if (!event) {
        throw new DomainError("NOT_FOUND", "Event not found");
      }

      if (organizerId && event.organizerId !== organizerId) {
        throw new DomainError("FORBIDDEN", "You do not own this event");
      }

      return publishEvent(store, eventId);
    },

    async unpublishEvent(eventId, organizerId = null) {
      const event = store.events.get(eventId);

      if (!event) {
        throw new DomainError("NOT_FOUND", "Event not found");
      }

      if (organizerId && event.organizerId !== organizerId) {
        throw new DomainError("FORBIDDEN", "You do not own this event");
      }

      return unpublishEvent(store, eventId);
    },

    async listEvents(options) {
      return listEventSummaries(store, options);
    },

    async listEventsByOrganizer(organizerId) {
      return listEventSummaries(store, { publishedOnly: false }).filter(
        (event) => store.events.get(event.id)?.organizerId === organizerId,
      );
    },

    async bookTickets(tierId, quantity, customer) {
      return bookTickets(store, tierId, quantity, customer, {
        createdAt: clock.now(),
        bookingHoldMs,
      });
    },

    async createBookingFromReservedSeats(tierId, quantity, customer) {
      return createBookingFromReservedSeats(store, tierId, quantity, customer, {
        createdAt: clock.now(),
        bookingHoldMs,
      });
    },

    async getBookingById(bookingId) {
      return store.bookings.get(bookingId) ?? null;
    },

    async getBookingByReference(reference) {
      return findBookingByReference(store, reference) ?? null;
    },

    async checkInBooking(reference, eventId, checkedInAt) {
      const booking = findBookingByReference(store, reference);
      const tier = booking ? store.tiers.get(booking.tierId) : null;

      if (
        !booking ||
        !tier ||
        tier.eventId !== eventId ||
        booking.status !== "paid" ||
        booking.cancelledAt != null ||
        booking.refundStatus === "pending" ||
        booking.refundStatus === "succeeded"
      ) {
        return { checkedIn: false, checkedInAt: null };
      }

      if (booking.checkedInAt != null) {
        return { checkedIn: false, checkedInAt: booking.checkedInAt };
      }

      booking.checkedInAt = checkedInAt;
      return { checkedIn: true, checkedInAt };
    },

    async listBookingsByCustomer(userId) {
      return [...store.bookings.values()].filter(
        (booking) => booking.customer === userId,
      );
    },

    async listExpiredPendingBookings(now) {
      return [...store.bookings.values()].filter(
        (booking) =>
          booking.status === "pending" &&
          Number.isFinite(booking.expiresAt) &&
          booking.expiresAt <= now,
      );
    },

    async listPendingWaitlistHandoffs() {
      return [...store.bookings.values()].filter(
        (booking) =>
          booking.status === "cancelled" &&
          booking.waitlistHandoffStatus === "pending",
      );
    },

    async cancelBooking(bookingId, options = {}) {
      return cancelBooking(store, bookingId, options);
    },

    async markWaitlistHandoffComplete(bookingId) {
      const booking = store.bookings.get(bookingId);

      if (!booking) {
        throw new DomainError("NOT_FOUND", "Booking not found");
      }

      if (booking.status !== "cancelled") {
        throw new DomainError(
          "INVALID_STATE",
          "Only cancelled bookings can complete a waitlist handoff",
        );
      }

      if (booking.waitlistHandoffStatus !== "pending") {
        return null;
      }

      booking.waitlistHandoffStatus = "completed";
      return booking;
    },

    async updateRefundStatus(bookingId, { status, reference = null }) {
      const booking = store.bookings.get(bookingId);

      if (!booking) {
        throw new DomainError("NOT_FOUND", "Booking not found");
      }

      if (
        !["succeeded", "failed"].includes(status) ||
        booking.status !== "cancelled" ||
        booking.refundStatus !== "pending"
      ) {
        throw new DomainError(
          "INVALID_STATE",
          "Refund is not pending or has already been processed",
        );
      }

      booking.refundStatus = status;
      booking.refundReference = reference;

      return booking;
    },

    async reserveSeats(tierId, quantity) {
      if (!Number.isSafeInteger(quantity) || quantity < 1) {
        throw new DomainError("VALIDATION", "Invalid seat quantity");
      }

      const tier = store.tiers.get(tierId);

      if (!tier) {
        throw new DomainError("TIER_NOT_FOUND", "Ticket tier not found");
      }

      if (tier.sold + quantity > tier.capacity) {
        throw new DomainError("SOLD_OUT", "Not enough seats available");
      }

      tier.sold += quantity;
      return tier;
    },

    async releaseSeats(tierId, quantity) {
      if (!Number.isSafeInteger(quantity) || quantity < 1) {
        throw new DomainError("VALIDATION", "Invalid seat quantity");
      }

      const tier = store.tiers.get(tierId);

      if (!tier || tier.sold < quantity) {
        throw new DomainError(
          "INVALID_STATE",
          "Cannot release more seats than are reserved",
        );
      }

      tier.sold -= quantity;
      return tier;
    },

    async createWaitlistEntry(entry) {
      const duplicate = [...waitlistEntries.values()].find(
        (item) =>
          item.tierId === entry.tierId &&
          item.userId === entry.userId &&
          ["waiting", "offered"].includes(item.status),
      );

      if (duplicate) {
        throw new DomainError(
          "ALREADY_ON_WAITLIST",
          "You are already on this waitlist",
        );
      }

      const savedEntry = {
        id: newId(),
        ...entry,
        status: "waiting",
        createdAt: entry.createdAt ?? Date.now(),
        offerExpiresAt: null,
        handoffStatus: "completed",
      };

      waitlistEntries.set(savedEntry.id, savedEntry);
      return savedEntry;
    },

    async acceptWaitlistOffer(id, userId, now) {
      const entry = waitlistEntries.get(id);

      if (
        !entry ||
        entry.userId !== userId ||
        entry.status !== "offered" ||
        !Number.isFinite(entry.offerExpiresAt) ||
        now >= entry.offerExpiresAt
      ) {
        return null;
      }

      const booking = createBookingFromReservedSeats(
        store,
        entry.tierId,
        entry.quantity,
        userId,
        {
          createdAt: clock.now(),
          bookingHoldMs,
        },
      );

      entry.status = "accepted";
      entry.offerExpiresAt = null;
      return booking;
    },

    async expireWaitlistOffer(id, now) {
      const entry = waitlistEntries.get(id);

      if (
        !entry ||
        entry.status !== "offered" ||
        now < entry.offerExpiresAt
      ) {
        return null;
      }

      const tier = store.tiers.get(entry.tierId);

      if (!tier || tier.sold < entry.quantity) {
        throw new DomainError(
          "INVALID_STATE",
          "Cannot release an unreserved waitlist offer",
        );
      }

      tier.sold -= entry.quantity;
      entry.status = "expired";
      entry.offerExpiresAt = null;
      entry.handoffStatus = "pending";
      return entry;
    },

    async listPendingOfferHandoffs() {
      return [...waitlistEntries.values()]
        .filter(
          (entry) =>
            entry.status === "expired" && entry.handoffStatus === "pending",
        )
        .sort(
          (left, right) =>
            left.createdAt - right.createdAt || left.id.localeCompare(right.id),
        );
    },

    async markOfferHandoffComplete(entryId) {
      const entry = waitlistEntries.get(entryId);

      if (!entry || entry.status !== "expired") {
        return null;
      }

      if (entry.handoffStatus !== "pending") {
        return null;
      }

      entry.handoffStatus = "completed";
      return entry;
    },

    async listWaitlistEntries(tierId, statuses = ["waiting", "offered"]) {
      return [...waitlistEntries.values()]
        .filter(
          (entry) => entry.tierId === tierId && statuses.includes(entry.status),
        )
        .sort((a, b) => a.createdAt - b.createdAt);
    },

    async listAllWaitlistEntries(statuses = ["waiting", "offered"]) {
      return [...waitlistEntries.values()]
        .filter((entry) => statuses.includes(entry.status))
        .sort((a, b) => a.createdAt - b.createdAt);
    },

    async listWaitlistEntriesByUser(userId, statuses = ["waiting", "offered"]) {
      return [...waitlistEntries.values()]
        .filter(
          (entry) => entry.userId === userId && statuses.includes(entry.status),
        )
        .sort((a, b) => a.createdAt - b.createdAt);
    },
    async getWaitlistEntryById(id) {
      return waitlistEntries.get(id) ?? null;
    },

    async updateWaitlistEntry(id, updates, { expectedStatus } = {}) {
      const entry = waitlistEntries.get(id);

      if (!entry) {
        throw new DomainError("NOT_FOUND", "Waitlist entry not found");
      }

      if (expectedStatus && entry.status !== expectedStatus) {
        return null;
      }

      Object.assign(entry, updates);
      return entry;
    },

    async offerWaitlistEntry(id, offerExpiresAt) {
      const entry = waitlistEntries.get(id);

      if (!entry || entry.status !== "waiting") {
        return null;
      }

      const tier = store.tiers.get(entry.tierId);

      if (!tier || tier.sold + entry.quantity > tier.capacity) {
        return null;
      }

      tier.sold += entry.quantity;
      entry.status = "offered";
      entry.offerExpiresAt = offerExpiresAt;

      return entry;
    },

    async updateBooking(booking) {
      if (!store.bookings.has(booking.id)) {
        return null;
      }

      store.bookings.set(booking.id, booking);
      return booking;
    },
  };
}
