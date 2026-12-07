import {
  createStore,
  createEvent,
  addTier,
  publishEvent,
  unpublishEvent,
  listEventSummaries,
  bookTickets,
  cancelBooking,
  findBookingByReference,
} from "../domain/inventory.js";
import { newId } from "../domain/ids.js";
import { DomainError } from "../domain/errors.js";

export function createMemoryRepository() {
  const store = createStore();
  const users = new Map();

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
      return bookTickets(store, tierId, quantity, customer);
    },

    async getBookingById(bookingId) {
      return store.bookings.get(bookingId) ?? null;
    },

    async getBookingByReference(reference) {
      return findBookingByReference(store, reference) ?? null;
    },

    async listBookingsByCustomer(userId) {
      return [...store.bookings.values()].filter(
        (booking) => booking.customer === userId,
      );
    },

    async cancelBooking(bookingId) {
      return cancelBooking(store, bookingId);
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
