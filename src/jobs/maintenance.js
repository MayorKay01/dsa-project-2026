import { createClock } from "../lib/clock.js";

export function createMaintenanceJob(
  repository,
  waitlistService,
  { clock = createClock() } = {},
) {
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

          await waitlistService.offerAvailableSeats(booking.tierId);
        } catch (error) {
          if (error.code !== "ALREADY_CANCELLED") {
            throw error;
          }
        }
      }

      await waitlistService.expireOffers();

      return { expiredBookingCount };
    },
  };
}
