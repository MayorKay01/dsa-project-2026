import { searchEvents } from "../domain/eventSearch.js";

export function createEventService(repository) {
  if (!repository) {
    throw new Error("An event repository is required");
  }

  return {
    async createEvent(input) {
      return repository.createEvent(input);
    },

    async getEvent(eventId) {
      return repository.getEventById(eventId);
    },

    async addTier(eventId, input) {
      return repository.addTier(eventId, input);
    },

    async publishEvent(eventId) {
      return repository.publishEvent(eventId);
    },

    async unpublishEvent(eventId) {
      return repository.unpublishEvent(eventId);
    },

    async listEvents(options = {}) {
      const summaries = await repository.listEvents();

      return searchEvents(
        summaries,
        {
          q: options.q,
          city: options.city,
          from: options.from,
          to: options.to,
          maxPriceCents: options.maxPriceCents,
          onlyAvailable: options.onlyAvailable,
        },
        options.sortBy ?? "date",
      );
    },
  };
}
