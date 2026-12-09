import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDatabase } from "../src/db/connection.js";
import { createSqliteRepository } from "../src/repositories/sqlite.js";
import { createBookingService } from "../src/services/bookingService.js";
import { createSeatService } from "../src/services/seatService.js";
import { createWaitlistService } from "../src/services/waitlistService.js";
import { createMaintenanceJob } from "../src/jobs/maintenance.js";
import { createMockPaymentGateway } from "../src/lib/mockPaymentGateway.js";
import { createClock } from "../src/lib/clock.js";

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

async function createSample(
  repository,
  capacity = 5,
  startsAt = "2027-01-01T10:00:00.000Z",
) {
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
      startsAt,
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

test("SQLite atomically claims and expires an offer without duplicate seat changes", async () => {
  const { repository, close } = setup();

  try {
    const { user, tier } = await createSample(repository, 1);
    await repository.reserveSeats(tier.id, 1);
    const entry = await repository.createWaitlistEntry({
      tierId: tier.id,
      userId: user.id,
      quantity: 1,
      createdAt: 1,
    });
    await repository.releaseSeats(tier.id, 1);

    const offers = await Promise.all([
      repository.offerWaitlistEntry(entry.id, 1000),
      repository.offerWaitlistEntry(entry.id, 2000),
    ]);

    assert.equal(offers.filter(Boolean).length, 1);
    assert.equal((await repository.getTierById(tier.id)).sold, 1);
    assert.equal(
      (await repository.getWaitlistEntryById(entry.id)).status,
      "offered",
    );

    const expirations = await Promise.all([
      repository.expireWaitlistOffer(entry.id, 2000),
      repository.expireWaitlistOffer(entry.id, 2000),
    ]);

    assert.equal(expirations.filter(Boolean).length, 1);
    assert.equal((await repository.getTierById(tier.id)).sold, 0);
    assert.equal(
      (await repository.getWaitlistEntryById(entry.id)).status,
      "expired",
    );
    assert.equal(
      (await repository.getWaitlistEntryById(entry.id)).handoffStatus,
      "pending",
    );
  } finally {
    close();
  }
});

test("SQLite retries a cancellation handoff after database restart without duplicate offers", async () => {
  const directory = mkdtempSync(join(tmpdir(), "ticketing-handoff-restart-"));
  const path = join(directory, "cancellation.db");
  let db;

  try {
    db = createDatabase(path);
    const repository = createSqliteRepository(db);
    const { user, tier } = await createSample(repository, 1);
    const secondUser = await repository.createUser({
      name: "Second Attendee",
      email: `attendee-${Math.random()}@example.com`,
      passwordHash: "test-hash",
    });
    const seatService = createSeatService(repository);
    const waitlistService = createWaitlistService(repository, seatService);
    const bookingService = createBookingService(
      repository,
      createMockPaymentGateway(),
      { waitlistService },
    );
    const booking = await bookingService.createBooking(tier.id, 1, user.id);
    const first = await repository.createWaitlistEntry({
      tierId: tier.id,
      userId: user.id,
      quantity: 1,
      createdAt: 1,
    });
    const second = await repository.createWaitlistEntry({
      tierId: tier.id,
      userId: secondUser.id,
      quantity: 1,
      createdAt: 2,
    });

    waitlistService.offerAvailableSeats = async () => {
      throw new Error("Simulated handoff failure");
    };

    const cancelled = await bookingService.cancelBooking(
      booking.reference,
      user.id,
    );
    assert.equal(cancelled.waitlistHandoffStatus, "pending");
    assert.equal((await repository.getTierById(tier.id)).sold, 0);
    db.close();
    db = null;

    db = createDatabase(path);
    const reopenedRepository = createSqliteRepository(db);
    const reopenedSeatService = createSeatService(reopenedRepository);
    const reopenedWaitlistService = createWaitlistService(
      reopenedRepository,
      reopenedSeatService,
    );
    const maintenanceJob = createMaintenanceJob(
      reopenedRepository,
      reopenedWaitlistService,
    );

    assert.equal(
      (await reopenedRepository.getBookingById(booking.id))
        .waitlistHandoffStatus,
      "pending",
    );
    await maintenanceJob.run();
    await maintenanceJob.run();

    assert.equal((await reopenedRepository.getTierById(tier.id)).sold, 1);
    assert.equal(
      (await reopenedRepository.getBookingById(booking.id))
        .waitlistHandoffStatus,
      "completed",
    );
    assert.equal(
      (await reopenedRepository.getWaitlistEntryById(first.id)).status,
      "offered",
    );
    assert.equal(
      (await reopenedRepository.getWaitlistEntryById(second.id)).status,
      "waiting",
    );
    assert.equal(
      (await reopenedRepository.listWaitlistEntries(tier.id, ["offered"]))
        .length,
      1,
    );
  } finally {
    db?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("SQLite retries an expired-offer handoff after database restart", async () => {
  const directory = mkdtempSync(join(tmpdir(), "ticketing-offer-restart-"));
  const path = join(directory, "expired-offer.db");
  const clock = createClock(1000);
  let db;

  try {
    db = createDatabase(path);
    const repository = createSqliteRepository(db, { clock });
    const { user, tier } = await createSample(
      repository,
      3,
      "2099-01-01T10:00:00.000Z",
    );
    const seatService = createSeatService(repository);
    const waitlistService = createWaitlistService(repository, seatService, {
      clock,
      waitlistOfferMs: 100,
    });
    const first = await repository.createWaitlistEntry({
      tierId: tier.id,
      userId: user.id,
      quantity: 1,
      createdAt: 1,
    });

    await waitlistService.offerAvailableSeats(tier.id);
    const laterUsers = [];

    for (let index = 2; index <= 4; index += 1) {
      const laterUser = await repository.createUser({
        name: `Attendee ${index}`,
        email: `attendee-${index}-${Math.random()}@example.com`,
        passwordHash: "test-hash",
      });
      laterUsers.push(
        await repository.createWaitlistEntry({
          tierId: tier.id,
          userId: laterUser.id,
          quantity: 1,
          createdAt: index,
        }),
      );
    }

    clock.advance(100);

    const offerWaitlistEntry =
      repository.offerWaitlistEntry.bind(repository);
    let offerAttempts = 0;
    repository.offerWaitlistEntry = async (...args) => {
      offerAttempts += 1;

      if (offerAttempts === 2) {
        throw new Error("Simulated next-offer failure");
      }

      return offerWaitlistEntry(...args);
    };
    await assert.rejects(waitlistService.expireOffers(), /next-offer failure/);
    assert.equal((await repository.getTierById(tier.id)).sold, 1);
    assert.equal(
      (await repository.getWaitlistEntryById(first.id)).status,
      "expired",
    );
    assert.equal(
      (await repository.getWaitlistEntryById(first.id)).handoffStatus,
      "pending",
    );
    assert.equal(
      (await repository.getWaitlistEntryById(laterUsers[0].id)).status,
      "offered",
    );
    repository.offerWaitlistEntry = offerWaitlistEntry;
    db.close();
    db = null;

    db = createDatabase(path);
    const reopenedRepository = createSqliteRepository(db, { clock });
    const reopenedSeatService = createSeatService(reopenedRepository);
    const reopenedWaitlistService = createWaitlistService(
      reopenedRepository,
      reopenedSeatService,
      { clock, waitlistOfferMs: 100 },
    );
    const maintenanceJob = createMaintenanceJob(
      reopenedRepository,
      reopenedWaitlistService,
      { clock },
    );

    await maintenanceJob.run();
    await maintenanceJob.run();

    assert.equal((await reopenedRepository.getTierById(tier.id)).sold, 3);
    assert.equal(
      (await reopenedRepository.getWaitlistEntryById(first.id)).handoffStatus,
      "completed",
    );
    for (const entry of laterUsers) {
      assert.equal(
        (await reopenedRepository.getWaitlistEntryById(entry.id)).status,
        "offered",
      );
    }
    assert.equal(
      (await reopenedRepository.listWaitlistEntries(tier.id, ["offered"]))
        .length,
      3,
    );
  } finally {
    db?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("SQLite offer acceptance racing expiry has exactly one winner", async () => {
  const db = createDatabase(":memory:");
  const clock = createClock(1000);
  const repository = createSqliteRepository(db, { clock });

  try {
    const { user, tier } = await createSample(
      repository,
      1,
      "2099-01-01T10:00:00.000Z",
    );
    const seatService = createSeatService(repository);
    const waitlistService = createWaitlistService(repository, seatService, {
      clock,
      waitlistOfferMs: 100,
    });
    const entry = await repository.createWaitlistEntry({
      tierId: tier.id,
      userId: user.id,
      quantity: 1,
      createdAt: 1,
    });
    await waitlistService.offerAvailableSeats(tier.id);

    const [acceptance, expiration] = await Promise.allSettled([
      waitlistService.acceptOffer(entry.id, user.id),
      repository.expireWaitlistOffer(entry.id, 1100),
    ]);
    const accepted = acceptance.status === "fulfilled";
    const expired =
      expiration.status === "fulfilled" && expiration.value !== null;

    assert.equal(Number(accepted) + Number(expired), 1);

    const savedEntry = await repository.getWaitlistEntryById(entry.id);
    const bookings = await repository.listBookingsByCustomer(user.id);
    assert.equal(
      savedEntry.status,
      accepted ? "accepted" : "expired",
    );
    assert.equal(bookings.length, accepted ? 1 : 0);
    assert.equal(
      (await repository.getTierById(tier.id)).sold,
      accepted ? 1 : 0,
    );
  } finally {
    db.close();
  }
});

test("SQLite keeps failed offer acceptance retryable and prevents duplicate acceptance", async () => {
  const { repository, db, close } = setup();

  try {
    const { user, tier } = await createSample(
      repository,
      1,
      "2099-01-01T10:00:00.000Z",
    );
    const seatService = createSeatService(repository);
    const waitlistService = createWaitlistService(repository, seatService);

    await seatService.reserveSeats(tier.id, 1);
    const entry = await repository.createWaitlistEntry({
      tierId: tier.id,
      userId: user.id,
      quantity: 1,
      createdAt: Date.now(),
    });
    await seatService.releaseSeats(tier.id, 1);
    await waitlistService.offerAvailableSeats(tier.id);

    db.exec(`
      CREATE TRIGGER reject_offer_booking
      BEFORE INSERT ON bookings
      BEGIN
        SELECT RAISE(FAIL, 'simulated booking insertion failure');
      END;
    `);

    await assert.rejects(
      waitlistService.acceptOffer(entry.id, user.id),
      /simulated booking insertion failure/,
    );
    assert.equal(
      (await repository.getWaitlistEntryById(entry.id)).status,
      "offered",
    );
    assert.equal((await repository.getTierById(tier.id)).sold, 1);
    assert.equal((await repository.listBookingsByCustomer(user.id)).length, 0);

    db.exec("DROP TRIGGER reject_offer_booking");

    const acceptances = await Promise.allSettled([
      waitlistService.acceptOffer(entry.id, user.id),
      waitlistService.acceptOffer(entry.id, user.id),
    ]);

    assert.equal(
      acceptances.filter((result) => result.status === "fulfilled").length,
      1,
    );
    assert.equal(
      acceptances.filter((result) => result.status === "rejected").length,
      1,
    );
    assert.equal((await repository.listBookingsByCustomer(user.id)).length, 1);
    assert.equal((await repository.getTierById(tier.id)).sold, 1);
    assert.equal(
      (await repository.getWaitlistEntryById(entry.id)).status,
      "accepted",
    );
  } finally {
    close();
  }
});

test("SQLite paid cancellation issues one refund under concurrent requests", async () => {
  const { repository, close } = setup();

  try {
    const { user, tier } = await createSample(
      repository,
      1,
      "2099-01-01T10:00:00.000Z",
    );
    const seatService = createSeatService(repository);
    const waitlistService = createWaitlistService(repository, seatService);
    const gateway = createMockPaymentGateway();
    let refundCount = 0;
    const refund = gateway.refund.bind(gateway);
    gateway.refund = async (input) => {
      refundCount += 1;
      return refund(input);
    };
    const bookingService = createBookingService(repository, gateway, {
      waitlistService,
    });
    const booking = await bookingService.createBooking(tier.id, 1, user.id);
    await bookingService.payForBooking(booking.reference, user.id);

    const cancellations = await Promise.allSettled([
      bookingService.cancelBooking(booking.reference, user.id),
      bookingService.cancelBooking(booking.reference, user.id),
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
    assert.equal((await repository.getTierById(tier.id)).sold, 0);

    const cancelled = await repository.getBookingById(booking.id);
    assert.equal(cancelled.status, "cancelled");
    assert.equal(cancelled.refundStatus, "succeeded");
    assert.equal(cancelled.waitlistHandoffStatus, "completed");
  } finally {
    close();
  }
});

test("SQLite cancels a zero-refund paid booking and offers its seat only once", async () => {
  const db = createDatabase(":memory:");
  const now = Date.now();
  const clock = createClock(now);
  const repository = createSqliteRepository(db, { clock });
  let refundCount = 0;

  try {
    const { tier } = await createSample(
      repository,
      1,
      new Date(now + 24 * 60 * 60 * 1000).toISOString(),
    );
    const firstUser = await repository.createUser({
      name: "First Attendee",
      email: `attendee-first-${Math.random()}@example.com`,
      passwordHash: "test-hash",
    });
    const secondUser = await repository.createUser({
      name: "Second Attendee",
      email: `attendee-${Math.random()}@example.com`,
      passwordHash: "test-hash",
    });
    const seatService = createSeatService(repository);
    const waitlistService = createWaitlistService(repository, seatService, {
      clock,
    });
    const gateway = createMockPaymentGateway();
    const refund = gateway.refund.bind(gateway);
    gateway.refund = async (input) => {
      refundCount += 1;
      return refund(input);
    };
    const bookingService = createBookingService(repository, gateway, {
      clock,
      waitlistService,
    });
    const booking = await bookingService.createBooking(tier.id, 1, firstUser.id);
    await bookingService.payForBooking(booking.reference, firstUser.id);
    const first = await waitlistService.joinWaitlist(
      tier.id,
      firstUser.id,
      1,
    );
    clock.advance(1);
    const second = await waitlistService.joinWaitlist(
      tier.id,
      secondUser.id,
      1,
    );

    const cancelled = await bookingService.cancelBooking(
      booking.reference,
      firstUser.id,
    );

    assert.equal(cancelled.status, "cancelled");
    assert.equal(cancelled.refundCents, 0);
    assert.equal(cancelled.refundStatus, "not_required");
    assert.equal(cancelled.waitlistHandoffStatus, "completed");
    assert.equal(refundCount, 0);
    assert.equal((await repository.getTierById(tier.id)).sold, 1);
    assert.equal(
      (await repository.getWaitlistEntryById(first.id)).status,
      "offered",
    );
    assert.equal(
      (await repository.getWaitlistEntryById(second.id)).status,
      "waiting",
    );

    await assert.rejects(
      bookingService.cancelBooking(booking.reference, firstUser.id),
    );

    assert.equal((await repository.getTierById(tier.id)).sold, 1);
    assert.equal(refundCount, 0);
    assert.equal(
      (await repository.getWaitlistEntryById(first.id)).status,
      "offered",
    );
    assert.equal(
      (await repository.getWaitlistEntryById(second.id)).status,
      "waiting",
    );
  } finally {
    db.close();
  }
});

test("Build 8 migration adds refund columns and preserves Build 7 bookings", () => {
  const directory = mkdtempSync(join(tmpdir(), "ticketing-build-7-"));
  const path = join(directory, "legacy.db");
  const legacyDb = new DatabaseSync(path);

  legacyDb.exec(`
    CREATE TABLE bookings (
      id TEXT PRIMARY KEY,
      reference TEXT NOT NULL UNIQUE,
      tier_id TEXT NOT NULL,
      customer TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      total_cents INTEGER NOT NULL,
      status TEXT NOT NULL,
      created_at INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL DEFAULT 0
    );
    INSERT INTO bookings (
      id, reference, tier_id, customer, quantity, total_cents,
      status, created_at, expires_at
    ) VALUES (
      'legacy-booking', 'LEGACY-REF', 'tier-1', 'user-1', 2, 10000,
      'paid', 1800000000000, 1800000900000
    );
    CREATE TABLE waitlist_entries (
      id TEXT PRIMARY KEY,
      tier_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      status TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      offer_expires_at INTEGER
    );
    INSERT INTO waitlist_entries (
      id, tier_id, user_id, quantity, status, created_at
    ) VALUES (
      'legacy-entry', 'tier-1', 'user-1', 1, 'expired', 1800000000000
    );
  `);
  legacyDb.close();

  let migratedDb;

  try {
    migratedDb = createDatabase(path);
    const booking = migratedDb
      .prepare("SELECT * FROM bookings WHERE id = ?")
      .get("legacy-booking");

    assert.equal(booking.reference, "LEGACY-REF");
    assert.equal(booking.status, "paid");
    assert.equal(booking.total_cents, 10000);
    assert.equal(booking.refund_status, "not_required");
    assert.equal(booking.waitlist_handoff_status, "completed");
    assert.equal(booking.refund_cents, null);
    assert.equal(booking.refund_reference, null);

    const columns = migratedDb
      .prepare("PRAGMA table_info(bookings)")
      .all()
      .map((column) => column.name);
    assert.ok(columns.includes("refund_status"));
    assert.ok(columns.includes("waitlist_handoff_status"));
    assert.ok(columns.includes("cancelled_at"));
    assert.ok(columns.includes("cancellation_reason"));
    const waitlistColumns = migratedDb
      .prepare("PRAGMA table_info(waitlist_entries)")
      .all()
      .map((column) => column.name);
    assert.ok(waitlistColumns.includes("handoff_status"));
    assert.equal(
      migratedDb
        .prepare("SELECT handoff_status FROM waitlist_entries WHERE id = ?")
        .get("legacy-entry").handoff_status,
      "completed",
    );
  } finally {
    migratedDb?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

test("Build 9 migration adds checked_in_at to a Build 8 database without losing booking data", () => {
  const directory = mkdtempSync(join(tmpdir(), "ticketing-build-8-"));
  const path = join(directory, "legacy.db");
  const legacyDb = new DatabaseSync(path);

  legacyDb.exec(`
    CREATE TABLE bookings (
      id TEXT PRIMARY KEY,
      reference TEXT NOT NULL UNIQUE,
      tier_id TEXT NOT NULL,
      customer TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      total_cents INTEGER NOT NULL,
      status TEXT NOT NULL,
      created_at INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL DEFAULT 0,
      refund_cents INTEGER,
      refund_reference TEXT,
      refund_status TEXT NOT NULL DEFAULT 'not_required',
      cancelled_at INTEGER,
      cancellation_reason TEXT,
      waitlist_handoff_status TEXT NOT NULL DEFAULT 'completed'
    );
    INSERT INTO bookings (
      id, reference, tier_id, customer, quantity, total_cents, status,
      created_at, expires_at, refund_cents, refund_reference, refund_status,
      cancelled_at, cancellation_reason, waitlist_handoff_status
    ) VALUES (
      'build-8-booking', 'BUILD-8-REF', 'tier-1', 'user-1', 2, 10000, 'paid',
      1800000000000, 1800000900000, NULL, NULL, 'not_required',
      NULL, NULL, 'completed'
    );
  `);
  legacyDb.close();

  let migratedDb;

  try {
    migratedDb = createDatabase(path);
    const booking = migratedDb
      .prepare("SELECT * FROM bookings WHERE id = ?")
      .get("build-8-booking");
    const columns = migratedDb
      .prepare("PRAGMA table_info(bookings)")
      .all()
      .map((column) => column.name);

    assert.ok(columns.includes("checked_in_at"));
    assert.equal(booking.reference, "BUILD-8-REF");
    assert.equal(booking.tier_id, "tier-1");
    assert.equal(booking.customer, "user-1");
    assert.equal(booking.quantity, 2);
    assert.equal(booking.total_cents, 10000);
    assert.equal(booking.status, "paid");
    assert.equal(booking.created_at, 1800000000000);
    assert.equal(booking.expires_at, 1800000900000);
    assert.equal(booking.refund_status, "not_required");
    assert.equal(booking.waitlist_handoff_status, "completed");
    assert.equal(booking.checked_in_at, null);
  } finally {
    migratedDb?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
