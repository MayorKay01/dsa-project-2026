import test from "node:test";
import assert from "node:assert/strict";

import { createMemoryRepository } from "../src/repositories/memory.js";
import { createSeatService } from "../src/services/seatService.js";
import { createWaitlistService } from "../src/services/waitlistService.js";
import { createClock } from "../src/lib/clock.js";

const NOW = Date.parse("2027-01-01T10:00:00.000Z");

async function setup() {
  const clock = createClock(NOW);
  const repository = createMemoryRepository({ clock });
  const seatService = createSeatService(repository);

  const waitlistService = createWaitlistService(repository, seatService, {
    clock,
    waitlistOfferMs: 60_000,
  });

  const event = await repository.createEvent({
    title: "Test Event",
    city: "Lagos",
    venue: "Test Venue",
    startsAt: "2027-06-15T10:00:00.000Z",
  });

  const tier = await repository.addTier(event.id, {
    name: "Regular",
    priceCents: 500000,
    capacity: 1,
  });

  await repository.publishEvent(event.id);

  await seatService.reserveSeats(tier.id, 1);

  return {
    clock,
    repository,
    seatService,
    waitlistService,
    tier,
  };
}

test("waitlist offers available seats in FIFO order", async () => {
  const { tier, waitlistService, repository, seatService } = await setup();

  const first = await waitlistService.joinWaitlist(tier.id, "user-a", 1);

  const second = await waitlistService.joinWaitlist(tier.id, "user-b", 1);

  assert.equal(first.position, 1);
  assert.equal(second.position, 2);

  await seatService.releaseSeats(tier.id, 1);
  await waitlistService.offerAvailableSeats(tier.id);

  const firstEntry = await repository.getWaitlistEntryById(first.id);
  const secondEntry = await repository.getWaitlistEntryById(second.id);

  assert.equal(firstEntry.status, "offered");
  assert.equal(secondEntry.status, "waiting");
});

test("accepting an offer creates a booking without releasing its reserved seat", async () => {
  const { tier, waitlistService, repository, seatService } = await setup();
  const entry = await waitlistService.joinWaitlist(tier.id, "user-a", 1);

  await seatService.releaseSeats(tier.id, 1);
  await waitlistService.offerAvailableSeats(tier.id);

  assert.equal((await repository.getTierById(tier.id)).sold, 1);

  const booking = await waitlistService.acceptOffer(entry.id, "user-a");

  assert.equal(booking.status, "pending");
  assert.equal(booking.tierId, tier.id);
  assert.equal(booking.quantity, 1);
  assert.equal((await repository.getTierById(tier.id)).sold, 1);
  assert.equal(
    (await repository.getWaitlistEntryById(entry.id)).status,
    "accepted",
  );
});

test("duplicate waitlist entries are rejected", async () => {
  const { tier, waitlistService } = await setup();

  await waitlistService.joinWaitlist(tier.id, "user-a", 1);

  await assert.rejects(waitlistService.joinWaitlist(tier.id, "user-a", 1), {
    code: "ALREADY_ON_WAITLIST",
  });
});

test("joining a waitlist when tickets are available is rejected", async () => {
  const { tier, waitlistService, seatService } = await setup();

  await seatService.releaseSeats(tier.id, 1);

  await assert.rejects(waitlistService.joinWaitlist(tier.id, "user-a", 1), {
    code: "NOT_SOLD_OUT",
  });
});

test("expired offers pass to the next person in the queue", async () => {
  const { clock, tier, waitlistService, repository, seatService } =
    await setup();

  const first = await waitlistService.joinWaitlist(tier.id, "user-a", 1);
  const second = await waitlistService.joinWaitlist(tier.id, "user-b", 1);

  await seatService.releaseSeats(tier.id, 1);
  await waitlistService.offerAvailableSeats(tier.id);

  clock.advance(60_000);

  await waitlistService.expireOffers();

  const firstEntry = await repository.getWaitlistEntryById(first.id);
  const secondEntry = await repository.getWaitlistEntryById(second.id);

  assert.equal(firstEntry.status, "expired");
  assert.equal(secondEntry.status, "offered");
});

test("accepting an expired offer is rejected", async () => {
  const { clock, tier, waitlistService, repository, seatService } =
    await setup();

  const entry = await waitlistService.joinWaitlist(tier.id, "user-a", 1);

  await seatService.releaseSeats(tier.id, 1);
  await waitlistService.offerAvailableSeats(tier.id);

  clock.advance(60_000);

  await assert.rejects(waitlistService.acceptOffer(entry.id, "user-a"), {
    code: "OFFER_EXPIRED",
  });

  const updated = await repository.getWaitlistEntryById(entry.id);
  assert.equal(updated.status, "expired");
});
