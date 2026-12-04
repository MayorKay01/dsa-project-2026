export function createEventService(repository) {
  if (!repository) {
    throw new Error("An event repository is required");
  }

  return {
    async createEvent(input) {
      return repository.createEvent(input);
    },

    async getEvent(eventId) {
      const event = await repository.getEventById(eventId);

      if (!event) {
        return null;
      }

      return event;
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
      return repository.listEvents(options);
    },
  };
}
