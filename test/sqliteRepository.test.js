import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createDatabase } from "../src/db/connection.js";
import { createSqliteRepository } from "../src/repositories/sqlite.js";

function setup() {
  const db = createDatabase(":memory:");
  const repository = createSqliteRepository(db);

  return {
    db,
    repository,
    close() {
      db.close();
    },
  };
}

async function createSample(repository, capacity = 5) {
  const user = await repository.createUser({
    name: "Test Organizer",
    email: `organizer-${Math.random()}@example.com`,
    passwordHash: "test-hash",
    role: "organizer",
  });

  const event = await repository.createEvent(
    {
      title: "SQLite Test Event",
      city: "Lagos",
      venue: "Test Venue",
      startsAt: "2027-01-01T10:00:00.000Z",
    },
    user.id,
  );

  const tier = await repository.addTier(
    event.id,
    {
      name: "Regular",
      priceCents: 5000,
      capacity,
    },
    user.id,
  );

  await repository.publishEvent(event.id, user.id);

  return { user, event, tier };
}

test("SQLite persists data after closing and reopening a database", async () => {
  const path = `data/sqlite-persistence-${Date.now()}.db`;

  const db1 = createDatabase(path);
  const repository1 = createSqliteRepository(db1);

  const { user, event, tier } = await createSample(repository1);
  const booking = await repository1.bookTickets(tier.id, 2, user.id);

  db1.close();

  const db2 = createDatabase(path);
  const repository2 = createSqliteRepository(db2);

  try {
    const savedEvent = await repository2.getEventById(event.id);
    const savedBooking = await repository2.getBookingByReference(
      booking.reference,
    );

    assert.equal(savedEvent.title, "SQLite Test Event");
    assert.equal(savedBooking.quantity, 2);
    assert.equal(savedBooking.status, "pending");
    assert.equal((await repository2.getTierById(tier.id)).sold, 2);
  } finally {
    db2.close();
  }
});

test("SQLite repository returns the expected JavaScript record shapes", async () => {
  const { repository, close } = setup();

  try {
    const { user, event, tier } = await createSample(repository);
    const booking = await repository.bookTickets(tier.id, 1, user.id);

    assert.equal((await repository.getUserById(user.id)).email, user.email);
    assert.equal(
      (await repository.getEventById(event.id)).organizerId,
      user.id,
    );
    assert.equal((await repository.getTierById(tier.id)).priceCents, 5000);
    assert.equal(
      (await repository.getBookingById(booking.id)).totalCents,
      5000,
    );

    assert.equal(await repository.getTierById("missing-tier"), null);
    assert.equal(await repository.getEventById("missing-event"), null);
    assert.equal(await repository.getBookingById("missing-booking"), null);
  } finally {
    close();
  }
});

test("SQL-looking event titles are stored as plain text", async () => {
  const { repository, db, close } = setup();

  try {
    const { user } = await createSample(repository);
    const maliciousTitle = "'; DROP TABLE events; --";

    const event = await repository.createEvent(
      {
        title: maliciousTitle,
        city: "Lagos",
        venue: "Test Venue",
        startsAt: "2027-01-01T10:00:00.000Z",
      },
      user.id,
    );

    assert.equal(event.title, maliciousTitle);

    const result = db.prepare("SELECT COUNT(*) AS count FROM events").get();
    assert.ok(result.count >= 1);

    assert.equal(
      await repository.getEventById("'; DROP TABLE events; --"),
      null,
    );
  } finally {
    close();
  }
});

test("SQLite prevents bookings from exceeding ticket capacity", async () => {
  const { repository, close } = setup();

  try {
    const { user, tier } = await createSample(repository, 3);

    await repository.bookTickets(tier.id, 2, user.id);

    await assert.rejects(
      repository.bookTickets(tier.id, 2, user.id),
      (error) => error.code === "SOLD_OUT",
    );

    assert.equal((await repository.getTierById(tier.id)).sold, 2);
  } finally {
    close();
  }
});

test("SQLite cancellation releases reserved seats", async () => {
  const { repository, close } = setup();

  try {
    const { user, tier } = await createSample(repository, 5);
    const booking = await repository.bookTickets(tier.id, 2, user.id);

    assert.equal((await repository.getTierById(tier.id)).sold, 2);

    await repository.cancelBooking(booking.id);

    assert.equal((await repository.getTierById(tier.id)).sold, 0);
    assert.equal(
      (await repository.getBookingById(booking.id)).status,
      "cancelled",
    );
  } finally {
    close();
  }
});

test("SQLite prevents simultaneous cancellations from releasing seats twice", async () => {
  const { repository, close } = setup();

  try {
    const { user, tier } = await createSample(repository);
    const booking = await repository.bookTickets(tier.id, 2, user.id);

    const results = await Promise.allSettled([
      repository.cancelBooking(booking.id),
      repository.cancelBooking(booking.id),
    ]);

    assert.equal(
      results.filter((result) => result.status === "fulfilled").length,
      1,
    );

    assert.equal(
      results.filter((result) => result.status === "rejected").length,
      1,
    );

    assert.equal((await repository.getTierById(tier.id)).sold, 0);
    assert.equal(
      (await repository.getBookingById(booking.id)).status,
      "cancelled",
    );
  } finally {
    close();
  }
});

test("SQLite enforces ticket and event database constraints", () => {
  const { db, close } = setup();

  try {
    assert.throws(() => {
      db.prepare(
        `
        INSERT INTO ticket_tiers
          (id, event_id, name, price_cents, capacity, sold)
        VALUES ('bad', 'missing-event', 'Bad', 100, 1, 2)
      `,
      ).run();
    });

    assert.throws(() => {
      db.prepare(
        `
        INSERT INTO users (id, name, email, role)
        VALUES ('bad-role', 'Bad', 'bad@example.com', 'administrator')
      `,
      ).run();
    });
  } finally {
    close();
  }
});

test("SQLite rejects bookings for nonexistent ticket tiers", () => {
  const { db, close } = setup();

  try {
    assert.throws(() => {
      db.prepare(
        `
        INSERT INTO bookings
          (id, reference, tier_id, customer, quantity, total_cents)
        VALUES ('b1', 'REF-INVALID', 'missing-tier', 'customer-1', 1, 5000)
      `,
      ).run();
    });
  } finally {
    close();
  }
});

test("SQLite rejects duplicate booking references", async () => {
  const { repository, db, close } = setup();

  try {
    const { user, tier } = await createSample(repository);
    const booking = await repository.bookTickets(tier.id, 1, user.id);

    assert.throws(() => {
      db.prepare(
        `
        INSERT INTO bookings
          (id, reference, tier_id, customer, quantity, total_cents)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
      ).run("another-booking", booking.reference, tier.id, user.id, 1, 5000);
    });
  } finally {
    close();
  }
});
