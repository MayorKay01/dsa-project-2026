import { DomainError } from "../domain/errors.js";
import { verifyTicketToken } from "../lib/ticketToken.js";
import { createClock } from "../lib/clock.js";

function requireEligibleBooking(booking) {
  if (
    !booking ||
    booking.status !== "paid" ||
    booking.cancelledAt != null ||
    booking.refundStatus === "pending" ||
    booking.refundStatus === "succeeded"
  ) {
    throw new DomainError(
      "TICKET_NOT_ELIGIBLE",
      "This ticket is not eligible for check-in.",
    );
  }
}

export function createCheckInService(
  repository,
  { clock = createClock() } = {},
) {
  return {
    async checkIn(ticketToken, eventId) {
      if (typeof eventId !== "string" || !eventId.trim()) {
        throw new DomainError("VALIDATION", "An event ID is required.");
      }

      const ticket = verifyTicketToken(ticketToken);

      if (!ticket) {
        throw new DomainError("INVALID_TICKET", "Ticket code is invalid.");
      }

      const booking = await repository.getBookingByReference(ticket.reference);
      requireEligibleBooking(booking);

      const tier = await repository.getTierById(booking.tierId);

      if (!tier || tier.eventId !== eventId) {
        throw new DomainError(
          "WRONG_EVENT",
          "This ticket is for a different event.",
        );
      }

      const checkedInAt = clock.now();
      const result = await repository.checkInBooking(
        ticket.reference,
        eventId,
        checkedInAt,
      );

      if (result.checkedIn) {
        return {
          reference: ticket.reference,
          eventId,
          checkedInAt: result.checkedInAt,
        };
      }

      const latestBooking = await repository.getBookingByReference(
        ticket.reference,
      );
      requireEligibleBooking(latestBooking);

      const latestTier = await repository.getTierById(latestBooking.tierId);

      if (!latestTier || latestTier.eventId !== eventId) {
        throw new DomainError(
          "WRONG_EVENT",
          "This ticket is for a different event.",
        );
      }

      if (result.checkedInAt != null) {
        throw new DomainError(
          "ALREADY_CHECKED_IN",
          `This ticket was first checked in at ${new Date(result.checkedInAt).toISOString()}.`,
          { checkedInAt: result.checkedInAt },
        );
      }

      throw new DomainError(
        "TICKET_NOT_ELIGIBLE",
        "This ticket is not eligible for check-in.",
      );
    },
  };
}
