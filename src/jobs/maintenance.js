import { createClock } from "../lib/clock.js";

export function createMaintenanceJob(
  repository,
  waitlistService,
  { clock = createClock() } = {},
) {
  async function retryWaitlistHandoffs() {
    const pending = await repository.listPendingWaitlistHandoffs();

    for (const booking of pending) {
      await waitlistService.offerAvailableSeats(booking.tierId);
      await repository.markWaitlistHandoffComplete(booking.id);
    }
  }

  return {
    async run() {
      const now = clock.now();
      const expiredBookings = await repository.listExpiredPendingBookings(now);

      let expiredBookingCount = 0;

      for (const booking of expiredBookings) {
        try {
          await repository.cancelBooking(booking.id, {
            cancellationReason: "hold_expired",
            cancelledAt: now,
          });

          expiredBookingCount += 1;
        } catch (error) {
          if (error.code !== "ALREADY_CANCELLED") {
            throw error;
          }
        }
      }

      await retryWaitlistHandoffs();
      await waitlistService.expireOffers();

      return { expiredBookingCount };
    },
  };
}
