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

      const offered = await repository.offerWaitlistEntry(
        entry.id,
        clock.now() + waitlistOfferMs,
      );

      if (offered) {
        available -= entry.quantity;
      } else {
        available = await seatService.getAvailableSeats(tierId);

        if (entry.quantity > available) break;
      }
    }
  }

  async function getAllOfferedEntries() {
    return repository.listAllWaitlistEntries(["offered"]);
  }

  async function expireOffer(entry) {
    const expired = await repository.expireWaitlistOffer(
      entry.id,
      clock.now(),
    );

    if (expired) {
      await completeOfferHandoff(expired);
    }

    return expired;
  }

  async function completeOfferHandoff(entry) {
    await offerAvailableSeats(entry.tierId);
    await repository.markOfferHandoffComplete(entry.id);
  }

  async function retryPendingOfferHandoffs() {
    const pending = await repository.listPendingOfferHandoffs();

    for (const entry of pending) {
      await completeOfferHandoff(entry);
    }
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

      if (entry.status === "expired") {
        throw new DomainError("OFFER_EXPIRED", "This offer has expired");
      }

      if (entry.status !== "offered") {
        throw new DomainError("INVALID_STATE", "No active offer exists");
      }

      if (clock.now() >= entry.offerExpiresAt) {
        await expireOffer(entry);
        throw new DomainError("OFFER_EXPIRED", "This offer has expired");
      }

      const booking = await repository.acceptWaitlistOffer(
        entry.id,
        userId,
        clock.now(),
      );

      if (!booking) {
        const latest = await repository.getWaitlistEntryById(entry.id);

        if (
          latest &&
          latest.userId === userId &&
          (latest.status === "expired" ||
            (latest.status === "offered" &&
              clock.now() >= latest.offerExpiresAt))
        ) {
          if (latest.status === "offered") {
            await expireOffer(latest);
          }

          throw new DomainError("OFFER_EXPIRED", "This offer has expired");
        }

        throw new DomainError("INVALID_STATE", "Offer is no longer available");
      }

      return booking;
    },

    async expireOffers() {
      for (const entry of await getAllOfferedEntries()) {
        if (clock.now() < entry.offerExpiresAt) continue;

        await repository.expireWaitlistOffer(entry.id, clock.now());
      }

      await retryPendingOfferHandoffs();
    },
  };
}
