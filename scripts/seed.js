import { createDatabase } from "../src/db/connection.js";
import { createSqliteRepository } from "../src/repositories/sqlite.js";

const db = createDatabase();
const repository = createSqliteRepository(db);

async function seed() {
  const existingEvent = db
    .prepare("SELECT id FROM events WHERE title = ? AND city = ?")
    .get("Lagos Tech Conference", "Lagos");

  if (existingEvent) {
    console.log("Seed data already exists. Skipping.");
    return;
  }

  const event = await repository.createEvent({
    title: "Lagos Tech Conference",
    city: "Lagos",
    venue: "Landmark Centre",
    startsAt: "2027-06-15T10:00:00.000Z",
  });

  const tier = await repository.addTier(event.id, {
    name: "Regular",
    priceCents: 500000,
    capacity: 100,
  });

  await repository.publishEvent(event.id);

  console.log("Database seeded successfully!");
  console.log("Event:", await repository.getEventById(event.id));
  console.log("Ticket tier:", tier);
}

seed()
  .catch((error) => {
    console.error("Seeding failed:", error);
    process.exitCode = 1;
  })
  .finally(() => {
    db.close();
  });
