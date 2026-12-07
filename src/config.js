export const config = {
  port: Number(process.env.PORT) || 3000,
  bookingHoldMs: Number(process.env.BOOKING_HOLD_MS) || 15 * 60 * 1000,
  waitlistOfferMs: Number(process.env.WAITLIST_OFFER_MS) || 10 * 60 * 1000,
};
