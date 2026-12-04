import { DatabaseSync } from "node:sqlite";
import { createDatabase } from "../src/db/connection.js";
import { newId } from "../src/domain/ids.js";
const db = createDatabase("data/oversell-demo.db");

db.exec(`
  CREATE TABLE IF NOT EXISTS demo_tickets (
    id TEXT PRIMARY KEY,
    capacity INTEGER NOT NULL,
    sold INTEGER NOT NULL DEFAULT 0
  )
`);

const eventId = newId();
const tierId = newId();

db.prepare(
  `
  INSERT INTO events (id, title, city, venue, starts_at, status)
  VALUES (?, ?, ?, ?, ?, ?)
`,
).run(
  eventId,
  "Overselling Demonstration",
  "Lagos",
  "Test Venue",
  "2027-06-15T10:00:00.000Z",
  "published",
);

db.prepare(
  `
  INSERT INTO ticket_tiers
    (id, event_id, name, price_cents, capacity, sold)
  VALUES (?, ?, ?, ?, ?, ?)
`,
).run(tierId, eventId, "Limited", 5000, 1, 0);

console.log("Test event created with only 1 available ticket.");
