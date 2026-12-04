import { createDatabase } from "../src/db/connection.js";
import { createSqliteRepository } from "../src/repositories/sqlite.js";

const db = createDatabase(":memory:");
const repository = createSqliteRepository(db);

async function runDemo() {
  // BEFORE FIX: demonstrate the stale-read race condition.
  db.exec(`
    CREATE TABLE demo_tickets (
      id TEXT PRIMARY KEY,
      capacity INTEGER NOT NULL,
      sold INTEGER NOT NULL DEFAULT 0
    )
  `);

  db.prepare(
    "INSERT INTO demo_tickets (id, capacity, sold) VALUES (?, ?, ?)",
  ).run("demo-ticket-1", 1, 0);

  console.log("\n--- BEFORE FIX: RACE CONDITION ---");
  console.log("Ticket capacity: 1");
  console.log("Booking attempts: 50");

  // All 50 requests read the same original ticket count.
  const staleReads = Array.from({ length: 50 }, () =>
    db
      .prepare("SELECT capacity, sold FROM demo_tickets WHERE id = ?")
      .get("demo-ticket-1"),
  );

  let beforeSuccesses = 0;

  // Each request makes its decision using its earlier read.
  for (const ticket of staleReads) {
    if (ticket.sold < ticket.capacity) {
      db.prepare("UPDATE demo_tickets SET sold = sold + 1 WHERE id = ?").run(
        "demo-ticket-1",
      );

      beforeSuccesses++;
    }
  }

  const beforeResult = db
    .prepare("SELECT capacity, sold FROM demo_tickets WHERE id = ?")
    .get("demo-ticket-1");

  console.log("Successful bookings:", beforeSuccesses);
  console.log("Seats sold:", beforeResult.sold);
  console.log("Capacity exceeded:", beforeResult.sold > beforeResult.capacity);

  // AFTER FIX: use the real SQLite repository and atomic update.
  const event = await repository.createEvent({
    title: "Overselling Demonstration",
    city: "Lagos",
    venue: "Demo Venue",
    startsAt: "2027-06-15T10:00:00.000Z",
  });

  const tier = await repository.addTier(event.id, {
    name: "Last Ticket",
    priceCents: 5000,
    capacity: 1,
  });

  await repository.publishEvent(event.id);

  console.log("\n--- AFTER FIX: ATOMIC SQL UPDATE ---");
  console.log("Ticket capacity: 1");
  console.log("Booking attempts: 50");

  const attempts = Array.from({ length: 50 }, (_, index) =>
    repository
      .bookTickets(tier.id, 1, `Customer ${index + 1}`)
      .then(() => ({ success: true }))
      .catch((error) => ({ success: false, code: error.code })),
  );

  const results = await Promise.all(attempts);

  const successes = results.filter((result) => result.success).length;
  const failures = results.filter((result) => !result.success).length;

  const afterResult = await repository.getTierById(tier.id);

  console.log("Successful bookings:", successes);
  console.log("Rejected bookings:", failures);
  console.log("Seats sold:", afterResult.sold);
  console.log("Remaining seats:", afterResult.capacity - afterResult.sold);
}

runDemo()
  .catch((error) => {
    console.error("Demo failed:", error);
    process.exitCode = 1;
  })
  .finally(() => {
    db.close();
  });
