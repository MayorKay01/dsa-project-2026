import test from "node:test";
import assert from "node:assert/strict";

import { createDatabase } from "../src/db/connection.js";
import { createSqliteRepository } from "../src/repositories/sqlite.js";

test("50 simultaneous booking attempts cannot oversell tickets", async () => {
  const db = createDatabase(":memory:");
  const repository = createSqliteRepository(db);

  try {
    const organizer = await repository.createUser({
      name: "Test Organizer",
      email: "organizer@example.com",
      passwordHash: "test-hash",
      role: "organizer",
    });

    const event = await repository.createEvent({
      title: "Concurrency Test",
      city: "Lagos",
      venue: "Test Venue",
      startsAt: "2027-06-15T10:00:00.000Z",
    }, organizer.id);

    const tier = await repository.addTier(event.id, {
      name: "Limited Ticket",
      priceCents: 5000,
      capacity: 1,
    }, organizer.id);

    await repository.publishEvent(event.id, organizer.id);

    const customers = await Promise.all(
      Array.from({ length: 50 }, (_, index) =>
        repository.createUser({
          name: `Customer ${index}`,
          email: `customer-${index}@example.com`,
          passwordHash: "test-hash",
          role: "attendee",
        }),
      ),
    );

    const attempts = customers.map((customer) =>
      repository.bookTickets(tier.id, 1, customer.id),
    );

    const results = await Promise.allSettled(attempts);

    const successfulBookings = results.filter(
      (result) => result.status === "fulfilled",
    );

    const failedBookings = results.filter(
      (result) => result.status === "rejected",
    );

    assert.equal(successfulBookings.length, 1);
    assert.equal(failedBookings.length, 49);

    for (const result of failedBookings) {
      assert.equal(result.reason.code, "SOLD_OUT");
    }

    const updatedTier = await repository.getTierById(tier.id);

    assert.equal(updatedTier.sold, 1);

    const bookingCount = db
      .prepare("SELECT COUNT(*) AS count FROM bookings")
      .get().count;

    assert.equal(bookingCount, 1);
  } finally {
    db.close();
  }
});