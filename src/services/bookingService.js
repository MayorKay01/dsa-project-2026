import { calculateRefund } from "../domain/refundPolicy.js";
import { createClock } from "../lib/clock.js";
import { assertTransition } from "../domain/bookingStateMachine.js";
import { signTicketToken } from "../lib/ticketToken.js";

export function createBookingService(
  repository,
  paymentGateway,
  { clock = createClock(), waitlistService } = {},
) {
  if (!repository || !paymentGateway || !waitlistService) {
    throw new Error(
      "A repository, payment gateway, and waitlist service are required",
    );
  }

  async function completeWaitlistHandoff(booking) {
    await waitlistService.offerAvailableSeats(booking.tierId);
    const completed = await repository.markWaitlistHandoffComplete(booking.id);

    return completed ?? repository.getBookingById(booking.id);
  }

  return {
    async createBooking(tierId, quantity, userId) {
      if (!userId) {
        throw new Error("A user ID is required");
      }

      return repository.bookTickets(tierId, quantity, userId);
    },

    async listMyBookings(userId) {
      const bookings = await repository.listBookingsByCustomer(userId);

      return Promise.all(
        bookings.map(async (booking) => {
          const tier = await repository.getTierById(booking.tierId);
          const event = tier
            ? await repository.getEventById(tier.eventId)
            : null;

          return {
            ...booking,
            tier: tier ? { id: tier.id, name: tier.name } : null,
            event: event
              ? {
                  id: event.id,
                  title: event.title,
                  city: event.city,
                  venue: event.venue,
                  startsAt: event.startsAt,
                }
              : null,
            ...(booking.status === "paid"
              ? { ticketToken: signTicketToken(booking.reference) }
              : {}),
          };
        }),
      );
    },

    async getBooking(reference, userId) {
      const booking = await repository.getBookingByReference(reference);

      if (!booking) {
        return null;
      }

      if (booking.customer !== userId) {
        const error = new Error("Booking not found");
        error.code = "NOT_FOUND";
        throw error;
      }

      const tier = await repository.getTierById(booking.tierId);
      const event = tier ? await repository.getEventById(tier.eventId) : null;

      return {
        ...booking,
        tier: tier ? { id: tier.id, name: tier.name } : null,
        event: event
          ? {
              id: event.id,
              title: event.title,
              city: event.city,
              venue: event.venue,
              startsAt: event.startsAt,
            }
          : null,
      };
    },

    async payForBooking(reference, userId) {
      const booking = await repository.getBookingByReference(reference);

      if (!booking) {
        return null;
      }

      if (booking.customer !== userId) {
        const error = new Error("Booking not found");
        error.code = "NOT_FOUND";
        throw error;
      }

      if (
        booking.status === "cancelled" &&
        booking.cancellationReason === "hold_expired"
      ) {
        const error = new Error("Booking hold has expired");
        error.code = "BOOKING_EXPIRED";
        throw error;
      }

      if (
        booking.status === "pending" &&
        Number.isFinite(booking.expiresAt) &&
        clock.now() >= booking.expiresAt
      ) {
        await repository.cancelBooking(booking.id, {
          cancellationReason: "hold_expired",
          cancelledAt: clock.now(),
        });

        const error = new Error("Booking hold has expired");
        error.code = "BOOKING_EXPIRED";

        try {
          await completeWaitlistHandoff(booking);
        } catch (handoffError) {
          error.cause = handoffError;
        }

        throw error;
      }

      assertTransition(booking.status, "paid");

      const payment = await paymentGateway.charge({
        amountCents: booking.totalCents,
        bookingId: booking.id,
        userId,
      });

      if (!payment.success) {
        const error = new Error("Payment was declined");
        error.code = "PAYMENT_DECLINED";
        throw error;
      }

      booking.status = "paid";
      await repository.updateBooking(booking);

      return { booking, payment };
    },

    async cancelBooking(reference, userId) {
      const booking = await repository.getBookingByReference(reference);

      if (!booking) {
        return null;
      }

      if (booking.customer !== userId) {
        const error = new Error("Booking not found");
        error.code = "NOT_FOUND";
        throw error;
      }

      assertTransition(booking.status, "cancelled");

      let refundCents = null;

      if (booking.status === "paid") {
        const tier = await repository.getTierById(booking.tierId);
        const event = tier ? await repository.getEventById(tier.eventId) : null;

        if (!event) {
          const error = new Error("Event not found");
          error.code = "NOT_FOUND";
          throw error;
        }

        refundCents = calculateRefund({
          amountCents: booking.totalCents,
          startsAt: event.startsAt,
          now: clock.now(),
        });
      }

      const cancelledBooking = await repository.cancelBooking(booking.id, {
        refundCents,
        cancellationReason: "customer_request",
        cancelledAt: clock.now(),
      });

      let updatedBooking = cancelledBooking;
      let waitlistError;

      try {
        updatedBooking =
          (await completeWaitlistHandoff(cancelledBooking)) ?? cancelledBooking;
      } catch (error) {
        waitlistError = error;
      }

      let refundError;

      if (cancelledBooking.refundStatus === "pending") {
        try {
          const refund = await paymentGateway.refund({
            amountCents: refundCents,
            bookingId: booking.id,
          });

          updatedBooking = await repository.updateRefundStatus(booking.id, {
            status: refund.success ? "succeeded" : "failed",
            reference: refund.reference ?? null,
          });
        } catch (error) {
          try {
            await repository.updateRefundStatus(booking.id, {
              status: "failed",
            });
          } catch (statusError) {
            refundError = new AggregateError(
              [error, statusError],
              "Refund failed and its status could not be recorded",
            );
          }

          refundError ??= error;
        }
      }

      if (refundError && waitlistError) {
        throw new AggregateError(
          [refundError, waitlistError],
          "Cancellation completed, but refund and waitlist processing failed",
        );
      }

      if (refundError) throw refundError;

      return updatedBooking;
    },
  };
}
