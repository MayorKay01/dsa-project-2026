import test from "node:test";
import assert from "node:assert/strict";

import { createMemoryRepository } from "../src/repositories/memory.js";
import { createBookingService } from "../src/services/bookingService.js";
import { createMockPaymentGateway } from "../src/lib/mockPaymentGateway.js";
import { createClock } from "../src/lib/clock.js";
import { createSeatService } from "../src/services/seatService.js";
import { createWaitlistService } from "../src/services/waitlistService.js";
import { createMaintenanceJob } from "../src/jobs/maintenance.js";

const NOW = Date.parse("2027-01-01T10:00:00.000Z");

async function setup() {
  const clock = createClock(NOW);
  const repository = createMemoryRepository({
    clock,
    bookingHoldMs: 60_000,
  });

  const seatService = createSeatService(repository);
  const waitlistService = createWaitlistService(repository, seatService, {
    clock,
    waitlistOfferMs: 60_000,
  });

  const paymentGateway = createMockPaymentGateway();

  const bookingService = createBookingService(repository, paymentGateway, {
    clock,
  });

  const event = await repository.createEvent({
    title: "Test Event",
    city: "Lagos",
    venue: "Test Venue",
    startsAt: "2027-01-11T10:00:00.000Z",
  });

  const tier = await repository.addTier(event.id, {
    name: "Regular",
    priceCents: 500000,
    capacity: 5,
  });

  await repository.publishEvent(event.id);

  const maintenanceJob = createMaintenanceJob(repository, waitlistService, {
    clock,
  });

  return {
    clock,
    repository,
    tier,
    bookingService,
    maintenanceJob,
  };
}

test("unpaid booking expires, releases seats and rejects payment", async () => {
  const { clock, repository, tier, bookingService, maintenanceJob } =
    await setup();

  const booking = await bookingService.createBooking(tier.id, 1, "user-a");

  assert.equal((await repository.getTierById(tier.id)).sold, 1);

  clock.advance(60_000);

  await maintenanceJob.run();

  const expired = await repository.getBookingById(booking.id);

  assert.equal(expired.status, "cancelled");
  assert.equal(expired.cancellationReason, "hold_expired");
  assert.equal((await repository.getTierById(tier.id)).sold, 0);

  await assert.rejects(
    bookingService.payForBooking(booking.reference, "user-a"),
    { code: "BOOKING_EXPIRED" },
  );
});

test("maintenance does not expire paid bookings", async () => {
  const { clock, repository, tier, bookingService, maintenanceJob } =
    await setup();

  const booking = await bookingService.createBooking(tier.id, 1, "user-a");

  await bookingService.payForBooking(booking.reference, "user-a");

  clock.advance(60_000);

  await maintenanceJob.run();

  const unchanged = await repository.getBookingById(booking.id);

  assert.equal(unchanged.status, "paid");
  assert.equal((await repository.getTierById(tier.id)).sold, 1);
});

test("cancelling a paid booking gives a full refund 10 days before the event", async () => {
  const { repository, tier, bookingService } = await setup();

  const booking = await bookingService.createBooking(tier.id, 1, "user-a");

  await bookingService.payForBooking(booking.reference, "user-a");

  const cancelled = await bookingService.cancelBooking(
    booking.reference,
    "user-a",
  );

  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.refundCents, 500000);
  assert.equal(cancelled.refundStatus, "succeeded");
  assert.equal((await repository.getTierById(tier.id)).sold, 0);
});

test("cancelling twice is rejected without releasing seats twice", async () => {
  const { repository, tier, bookingService } = await setup();

  const booking = await bookingService.createBooking(tier.id, 1, "user-a");

  await bookingService.cancelBooking(booking.reference, "user-a");

  assert.equal((await repository.getTierById(tier.id)).sold, 0);

  await assert.rejects(
    bookingService.cancelBooking(booking.reference, "user-a"),
  );

  assert.equal((await repository.getTierById(tier.id)).sold, 0);
});
