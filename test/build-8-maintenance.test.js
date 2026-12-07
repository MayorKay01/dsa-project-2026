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

async function setup({ capacity = 5, gateway = createMockPaymentGateway() } = {}) {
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

  const bookingService = createBookingService(repository, gateway, {
    clock,
    waitlistService,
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
    capacity,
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
    waitlistService,
    gateway,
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

test("payment after hold expiry releases seats to the waitlist immediately", async () => {
  const { clock, repository, tier, bookingService, waitlistService } =
    await setup({ capacity: 1 });
  const booking = await bookingService.createBooking(tier.id, 1, "user-a");
  const entry = await waitlistService.joinWaitlist(tier.id, "user-b", 1);

  clock.advance(60_000);

  await assert.rejects(
    bookingService.payForBooking(booking.reference, "user-a"),
    { code: "BOOKING_EXPIRED" },
  );

  assert.equal((await repository.getBookingById(booking.id)).status, "cancelled");
  assert.equal(
    (await repository.getWaitlistEntryById(entry.id)).status,
    "offered",
  );
  assert.equal((await repository.getTierById(tier.id)).sold, 1);
});

test("expired payment returns BOOKING_EXPIRED and leaves a failed handoff pending", async () => {
  const { clock, repository, tier, bookingService, waitlistService, maintenanceJob } =
    await setup({ capacity: 1 });
  const booking = await bookingService.createBooking(tier.id, 1, "user-a");
  const entry = await waitlistService.joinWaitlist(tier.id, "user-b", 1);
  const offerAvailableSeats =
    waitlistService.offerAvailableSeats.bind(waitlistService);
  waitlistService.offerAvailableSeats = async () => {
    throw new Error("Simulated handoff failure");
  };

  clock.advance(60_000);

  await assert.rejects(
    bookingService.payForBooking(booking.reference, "user-a"),
    (error) =>
      error.code === "BOOKING_EXPIRED" &&
      error.cause?.message === "Simulated handoff failure",
  );

  assert.equal((await repository.getBookingById(booking.id)).status, "cancelled");
  assert.equal(
    (await repository.getBookingById(booking.id)).waitlistHandoffStatus,
    "pending",
  );
  assert.equal((await repository.getTierById(tier.id)).sold, 0);
  assert.equal(
    (await repository.getWaitlistEntryById(entry.id)).status,
    "waiting",
  );

  waitlistService.offerAvailableSeats = offerAvailableSeats;
  await maintenanceJob.run();

  assert.equal(
    (await repository.getWaitlistEntryById(entry.id)).status,
    "offered",
  );
  assert.equal((await repository.getTierById(tier.id)).sold, 1);
  assert.equal(
    (await repository.getBookingById(booking.id)).waitlistHandoffStatus,
    "completed",
  );
});

test("maintenance retries a failed waitlist handoff after cancellation", async () => {
  const {
    repository,
    tier,
    bookingService,
    waitlistService,
    maintenanceJob,
  } = await setup({ capacity: 1 });
  const booking = await bookingService.createBooking(tier.id, 1, "user-a");
  await bookingService.payForBooking(booking.reference, "user-a");
  const entry = await waitlistService.joinWaitlist(tier.id, "user-b", 1);
  const offerAvailableSeats =
    waitlistService.offerAvailableSeats.bind(waitlistService);
  let attempts = 0;

  waitlistService.offerAvailableSeats = async (tierId) => {
    attempts += 1;

    if (attempts === 1) {
      throw new Error("Simulated waitlist handoff failure");
    }

    return offerAvailableSeats(tierId);
  };

  const cancelled = await bookingService.cancelBooking(
    booking.reference,
    "user-a",
  );

  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.refundStatus, "succeeded");
  assert.equal((await repository.getTierById(tier.id)).sold, 0);
  assert.equal(
    (await repository.getBookingById(booking.id)).waitlistHandoffStatus,
    "pending",
  );

  await maintenanceJob.run();

  assert.equal(
    (await repository.getWaitlistEntryById(entry.id)).status,
    "offered",
  );
  assert.equal((await repository.getTierById(tier.id)).sold, 1);
  assert.equal(
    (await repository.getBookingById(booking.id)).waitlistHandoffStatus,
    "completed",
  );
  assert.equal(attempts, 2);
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

test("concurrent paid cancellations refund and offer the released seats once", async () => {
  const gateway = createMockPaymentGateway();
  let refundCount = 0;
  const refund = gateway.refund.bind(gateway);
  gateway.refund = async (input) => {
    refundCount += 1;
    return refund(input);
  };

  const { repository, tier, bookingService, waitlistService } = await setup({
    capacity: 1,
    gateway,
  });

  const booking = await bookingService.createBooking(tier.id, 1, "user-a");
  await bookingService.payForBooking(booking.reference, "user-a");

  const first = await waitlistService.joinWaitlist(tier.id, "user-b", 1);
  const second = await waitlistService.joinWaitlist(tier.id, "user-c", 1);

  const cancellations = await Promise.allSettled([
    bookingService.cancelBooking(booking.reference, "user-a"),
    bookingService.cancelBooking(booking.reference, "user-a"),
  ]);

  assert.equal(
    cancellations.filter((result) => result.status === "fulfilled").length,
    1,
  );
  assert.equal(
    cancellations.filter((result) => result.status === "rejected").length,
    1,
  );
  assert.equal(refundCount, 1);
  assert.equal((await repository.getTierById(tier.id)).sold, 1);
  assert.equal(
    (await repository.getWaitlistEntryById(first.id)).status,
    "offered",
  );
  assert.equal(
    (await repository.getWaitlistEntryById(second.id)).status,
    "waiting",
  );
});
