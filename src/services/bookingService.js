import { assertTransition } from "../domain/bookingStateMachine.js";

export function createBookingService(repository, paymentGateway) {
  if (!repository || !paymentGateway) {
    throw new Error("A repository and payment gateway are required");
  }

  return {
    async createBooking(tierId, quantity, userId) {
      if (!userId) {
        throw new Error("A user ID is required");
      }

      return repository.bookTickets(tierId, quantity, userId);
    },

    async payForBooking(bookingId, userId) {
      const booking = await repository.getBookingById(bookingId);

      if (!booking) {
        return null;
      }

      if (booking.customer !== userId) {
        const error = new Error("You are not allowed to pay for this booking");
        error.code = "FORBIDDEN";
        throw error;
      }

      if (booking.status !== "pending") {
        const error = new Error("Only pending bookings can be paid for");
        error.code = "INVALID_STATE";
        throw error;
      }

      const payment = await paymentGateway.charge({
        amountCents: booking.totalCents,
        bookingId: booking.id,
        userId,
      });

      if (!payment.success) {
        return {
          booking,
          payment,
        };
      }

      assertTransition(booking.status, "paid");
      booking.status = "paid";

      await repository.updateBooking(booking);

      return {
        booking,
        payment,
      };
    },

    async cancelBooking(bookingId, userId) {
      const booking = await repository.getBookingById(bookingId);

      if (!booking) {
        return null;
      }

      if (booking.customer !== userId) {
        const error = new Error("You are not allowed to cancel this booking");
        error.code = "FORBIDDEN";
        throw error;
      }

      if (booking.status !== "pending") {
        const error = new Error("Only pending bookings can be cancelled");
        error.code = "INVALID_STATE";
        throw error;
      }

      return repository.cancelBooking(bookingId);
    },
  };
}
