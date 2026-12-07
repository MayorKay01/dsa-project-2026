import { searchEvents } from "../domain/eventSearch.js";

export function createEventService(repository) {
  if (!repository) {
    throw new Error("An event repository is required");
  }

  return {
    async createEvent(input, organizerId) {
      return repository.createEvent(input, organizerId);
    },

    async getEvent(eventId) {
      return repository.getEventById(eventId);
    },
    async listOrganizerEvents(organizerId) {
      return repository.listEventsByOrganizer(organizerId);
    },
    async addTier(eventId, input, organizerId) {
      return repository.addTier(eventId, input, organizerId);
    },
    async publishEvent(eventId, organizerId) {
      return repository.publishEvent(eventId, organizerId);
    },

    async unpublishEvent(eventId, organizerId) {
      return repository.unpublishEvent(eventId, organizerId);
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
