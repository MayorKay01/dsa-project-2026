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

db.prepare(
  `
  INSERT INTO demo_tickets (id, capacity, sold)
  VALUES (?, ?, ?)
`,
).run("demo-ticket-1", 1, 0);

console.log("Demo ticket created: capacity 1, sold 0.");

const firstRequest = db
  .prepare("SELECT capacity, sold FROM demo_tickets WHERE id = ?")
  .get("demo-ticket-1");

const secondRequest = db
  .prepare("SELECT capacity, sold FROM demo_tickets WHERE id = ?")
  .get("demo-ticket-1");

console.log("First request sees:", firstRequest);
console.log("Second request sees:", secondRequest);

if (firstRequest.sold < firstRequest.capacity) {
  db.prepare("UPDATE demo_tickets SET sold = sold + 1 WHERE id = ?").run(
    "demo-ticket-1",
  );
}

if (secondRequest.sold < secondRequest.capacity) {
  db.prepare("UPDATE demo_tickets SET sold = sold + 1 WHERE id = ?").run(
    "demo-ticket-1",
  );
}

const finalResult = db
  .prepare("SELECT capacity, sold FROM demo_tickets WHERE id = ?")
  .get("demo-ticket-1");

console.log("Final ticket state:", finalResult);

db.close();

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
