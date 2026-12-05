import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";

import {
  getEvents,
  getEventById,
  getBookingById,
  createBooking,
  payBooking,
  cancelBooking,
  getAvailableSeats,
} from "../public/js/api.js";

import { events, bookings } from "../public/js/mockData.js";

const originalEvents = structuredClone(events);

beforeEach(() => {
  events.splice(0, events.length, ...structuredClone(originalEvents));
  bookings.length = 0;
});

describe("Frontend event API", () => {
  it("searches event titles without case sensitivity", async () => {
    const result = await getEvents({ search: "LAGOS TECH" });

    assert.equal(result.length, 1);
    assert.equal(result[0].id, "event-001");
  });

  it("searches event venues", async () => {
    const result = await getEvents({ search: "Landmark" });

    assert.equal(result.length, 1);
    assert.equal(result[0].id, "event-001");
  });

  it("filters events by city without case sensitivity", async () => {
    const result = await getEvents({ city: "ABUJA" });

    assert.equal(result.length, 1);
    assert.equal(result[0].city, "Abuja");
  });

  it("filters events by maximum ticket price", async () => {
    const result = await getEvents({ maxPrice: 150000 });

    assert.deepEqual(
      result.map((event) => event.id),
      ["event-002", "event-003"],
    );
  });

  it("filters events by date range", async () => {
    const result = await getEvents({
      fromDate: "2027-07-01",
      toDate: "2027-07-31",
    });

    assert.deepEqual(
      result.map((event) => event.id),
      ["event-002"],
    );
  });

  it("excludes sold-out events when onlyAvailable is true", async () => {
    const result = await getEvents({ onlyAvailable: true });

    assert.ok(
      result.every((event) =>
        event.tiers.some((tier) => tier.sold < tier.capacity),
      ),
    );
    assert.ok(!result.some((event) => event.id === "event-003"));
  });

  it("sorts events by date", async () => {
    const result = await getEvents({ sortBy: "date" });

    assert.deepEqual(
      result.map((event) => event.id),
      ["event-001", "event-002", "event-003"],
    );
  });

  it("sorts events by cheapest ticket price", async () => {
    const result = await getEvents({ sortBy: "price" });

    assert.deepEqual(
      result.map((event) => event.id),
      ["event-003", "event-002", "event-001"],
    );
  });

  it("sorts events by available seats", async () => {
    const result = await getEvents({ sortBy: "availability" });

    assert.deepEqual(
      result.map((event) => event.id),
      ["event-001", "event-002", "event-003"],
    );
  });

  it("does not mutate the original events array when sorting", async () => {
    const originalOrder = events.map((event) => event.id);

    await getEvents({ sortBy: "price" });

    assert.deepEqual(
      events.map((event) => event.id),
      originalOrder,
    );
  });

  it("rejects an invalid sort option", async () => {
    await assert.rejects(
      getEvents({ sortBy: "random" }),
      /Invalid sort option/,
    );
  });

  it("rejects an invalid date", async () => {
    await assert.rejects(getEvents({ fromDate: "not-a-date" }), /valid date/);
  });

  it("rejects a negative maximum price", async () => {
    await assert.rejects(
      getEvents({ maxPrice: -100 }),
      /non-negative whole number/,
    );
  });

  it("rejects a fractional maximum price", async () => {
    await assert.rejects(
      getEvents({ maxPrice: 100.5 }),
      /non-negative whole number/,
    );
  });

  it("returns null for an event that does not exist", async () => {
    assert.equal(await getEventById("missing-event"), null);
  });
});

describe("Frontend booking API", () => {
  it("creates a pending booking and reserves tickets", async () => {
    const booking = await createBooking("event-001", "tier-001", 2, "Mayowa");

    assert.equal(booking.status, "pending");
    assert.equal(booking.quantity, 2);
    assert.equal(booking.customerName, "Mayowa");
    assert.equal(events[0].tiers[0].sold, 37);
  });

  it("rejects a quantity outside 1 to 10", async () => {
    await assert.rejects(
      createBooking("event-001", "tier-001", 11, "Mayowa"),
      /Quantity must be between 1 and 10/,
    );
  });

  it("rejects booking more tickets than are available", async () => {
    await assert.rejects(
      createBooking("event-001", "tier-002", 6, "Mayowa"),
      /Not enough tickets available/,
    );
  });

  it("rejects an empty customer name", async () => {
    await assert.rejects(
      createBooking("event-001", "tier-001", 1, " "),
      /Customer name is required/,
    );
  });

  it("successfully pays a pending booking", async () => {
    const booking = await createBooking("event-001", "tier-001", 1, "Mayowa");

    const paidBooking = await payBooking(booking.id);

    assert.equal(paidBooking.status, "paid");
    assert.ok(paidBooking.paidAt);
  });

  it("keeps a booking pending when payment is declined", async () => {
    const booking = await createBooking("event-001", "tier-001", 1, "Mayowa");

    await assert.rejects(
      payBooking(booking.id, "declined"),
      /Payment was declined/,
    );

    const unchangedBooking = await getBookingById(booking.id);

    assert.equal(unchangedBooking.status, "pending");
  });

  it("rejects payment for an already paid booking", async () => {
    const booking = await createBooking("event-001", "tier-001", 1, "Mayowa");

    await payBooking(booking.id);

    await assert.rejects(payBooking(booking.id), /cannot be paid/);
  });

  it("cancels a pending booking and releases its tickets", async () => {
    const booking = await createBooking("event-001", "tier-001", 2, "Mayowa");

    const cancelledBooking = await cancelBooking(booking.id);

    assert.equal(cancelledBooking.status, "cancelled");
    assert.equal(events[0].tiers[0].sold, 35);
  });

  it("calculates available seats", () => {
    assert.equal(getAvailableSeats(events[0]), 70);
  });
});
