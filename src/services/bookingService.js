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

    async payForBooking(reference, userId) {
      const booking = await repository.getBookingByReference(reference);

      if (!booking) {
        return null;
      }

      if (booking.customer !== userId) {
        const error = new Error("You are not allowed to pay for this booking");
        error.code = "FORBIDDEN";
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
        const error = new Error("You are not allowed to cancel this booking");
        error.code = "FORBIDDEN";
        throw error;
      }

      assertTransition(booking.status, "cancelled");

      return repository.cancelBooking(booking.id);
    },
  };
}
