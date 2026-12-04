import { createDatabase } from "../src/db/connection.js";
const db = createDatabase("data/oversell-demo.db");

db.exec(`
  CREATE TABLE IF NOT EXISTS demo_tickets (
    id TEXT PRIMARY KEY,
    capacity INTEGER NOT NULL,
    sold INTEGER NOT NULL DEFAULT 0
  )
`);
db.prepare("DELETE FROM demo_tickets WHERE id = ?").run("demo-ticket-1");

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
  db.prepare("UPDATE ticket_tiers SET sold = sold - ? WHERE id = ?").run(
    booking.quantity,
    booking.tierId,
  );
  if (result.changes === 0) {
    throw new DomainError("SOLD_OUT", "Not enough tickets available");
  }
  if (result.changes === 0) {
    throw new DomainError("SOLD_OUT", "Not enough tickets available");
  }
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
