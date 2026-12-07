import { DomainError } from "../domain/errors.js";

export function createSeatService(repository) {
  return {
    async reserveSeats(tierId, quantity) {
      return repository.reserveSeats(tierId, quantity);
    },

    async releaseSeats(tierId, quantity) {
      return repository.releaseSeats(tierId, quantity);
    },

    async getAvailableSeats(tierId) {
      const tier = await repository.getTierById(tierId);

      if (!tier) {
        throw new DomainError("TIER_NOT_FOUND", "Ticket tier not found");
      }

      return tier.capacity - tier.sold;
    },
  };
}
