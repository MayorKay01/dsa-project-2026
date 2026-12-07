import { DomainError } from "../domain/errors.js";
import { createClock } from "../lib/clock.js";

export function createWaitlistService(
  repository,
  seatService,
  { clock = createClock(), waitlistOfferMs = 10 * 60 * 1000 } = {},
) {
  async function offerAvailableSeats(tierId) {
    const tier = await repository.getTierById(tierId);

    if (!tier) {
      throw new DomainError("TIER_NOT_FOUND", "Ticket tier not found");
    }

    let available = await seatService.getAvailableSeats(tierId);
    const waiting = await repository.listWaitlistEntries(tierId, ["waiting"]);

    for (const entry of waiting) {
      if (entry.quantity > available) break;

      await seatService.reserveSeats(tierId, entry.quantity);

      await repository.updateWaitlistEntry(entry.id, {
        status: "offered",
        offerExpiresAt: clock.now() + waitlistOfferMs,
      });

      available -= entry.quantity;
    }
  }

  async function getAllOfferedEntries() {
    return repository.listAllWaitlistEntries(["offered"]);
  }

  return {
    async joinWaitlist(tierId, userId, quantity) {
      if (!userId) {
        throw new DomainError("UNAUTHENTICATED", "Login required");
      }

      if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10) {
        throw new DomainError(
          "VALIDATION",
          "Quantity must be between 1 and 10",
        );
      }

      const available = await seatService.getAvailableSeats(tierId);

      if (available > 0) {
        throw new DomainError("NOT_SOLD_OUT", "Tickets are still available");
      }

      const entry = await repository.createWaitlistEntry({
        tierId,
        userId,
        quantity,
        createdAt: clock.now(),
      });

      const waiting = await repository.listWaitlistEntries(tierId, ["waiting"]);

      return {
        ...entry,
        position: waiting.findIndex((item) => item.id === entry.id) + 1,
      };
    },

    async listMyEntries(userId) {
      if (!userId) {
        throw new DomainError("UNAUTHENTICATED", "Login required");
      }

      return repository.listWaitlistEntriesByUser(userId);
    },

    offerAvailableSeats,

    async acceptOffer(entryId, userId) {
      const entry = await repository.getWaitlistEntryById(entryId);

      if (!entry || entry.userId !== userId) {
        throw new DomainError("NOT_FOUND", "Waitlist offer not found");
      }

      if (entry.status !== "offered") {
        throw new DomainError("INVALID_STATE", "No active offer exists");
      }

      if (clock.now() >= entry.offerExpiresAt) {
        const expired = await repository.updateWaitlistEntry(
          entry.id,
          {
            status: "expired",
            offerExpiresAt: null,
          },
          { expectedStatus: "offered" },
        );

        if (expired) {
          await seatService.releaseSeats(entry.tierId, entry.quantity);
          await offerAvailableSeats(entry.tierId);
        }

        throw new DomainError("OFFER_EXPIRED", "This offer has expired");
      }

      const accepted = await repository.updateWaitlistEntry(
        entry.id,
        {
          status: "accepted",
          offerExpiresAt: null,
        },
        { expectedStatus: "offered" },
      );

      if (!accepted) {
        throw new DomainError("INVALID_STATE", "Offer is no longer available");
      }

      const booking = await repository.createBookingFromReservedSeats(
        entry.tierId,
        entry.quantity,
        userId,
      );

      return booking;
    },

    async expireOffers() {
      const tiers = new Set();

      for (const entry of await getAllOfferedEntries()) {
        if (clock.now() < entry.offerExpiresAt) continue;

        const expired = await repository.updateWaitlistEntry(
          entry.id,
          {
            status: "expired",
            offerExpiresAt: null,
          },
          { expectedStatus: "offered" },
        );

        if (!expired) continue;

        await seatService.releaseSeats(entry.tierId, entry.quantity);
        tiers.add(entry.tierId);
      }

      for (const tierId of tiers) {
        await offerAvailableSeats(tierId);
      }
    },
  };
}
