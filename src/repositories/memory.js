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

export function createMemoryRepository() {
  const store = createStore();

  return {
    async createEvent(input) {
      return createEvent(store, input);
    },

    async getEventById(eventId) {
      return store.events.get(eventId) ?? null;
    },

    async addTier(eventId, input) {
      return addTier(store, eventId, input);
    },

    async getTierById(tierId) {
      return store.tiers.get(tierId) ?? null;
    },

    async publishEvent(eventId) {
      return publishEvent(store, eventId);
    },

    async unpublishEvent(eventId) {
      return unpublishEvent(store, eventId);
    },

    async listEvents(options) {
      return listEventSummaries(store, options);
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
