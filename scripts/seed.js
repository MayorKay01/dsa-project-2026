import { createSqliteRepository } from "../src/repositories/sqlite.js";

const repository = createSqliteRepository();

async function seed() {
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
  console.log("Event:", event);
  console.log("Ticket tier:", tier);
}

seed().catch((error) => {
  console.error("Seeding failed:", error);
  process.exitCode = 1;
});
