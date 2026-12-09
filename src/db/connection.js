import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "../config.js";

const schemaPath = fileURLToPath(new URL("./schema.sql", import.meta.url));

function addColumnIfMissing(database, table, column, definition) {
  const columns = database.prepare(`PRAGMA table_info(${table})`).all();

  const exists = columns.some((item) => item.name === column);

  if (!exists) {
    database.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function migrateDatabase(database) {
  addColumnIfMissing(database, "users", "password_hash", "TEXT");
  addColumnIfMissing(
    database,
    "users",
    "role",
    "TEXT NOT NULL DEFAULT 'attendee'",
  );
  addColumnIfMissing(database, "events", "organizer_id", "TEXT");

  addColumnIfMissing(
    database,
    "bookings",
    "created_at",
    "INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(
    database,
    "bookings",
    "expires_at",
    "INTEGER NOT NULL DEFAULT 0",
  );
  addColumnIfMissing(database, "bookings", "refund_cents", "INTEGER");
  addColumnIfMissing(database, "bookings", "refund_reference", "TEXT");
  addColumnIfMissing(
    database,
    "bookings",
    "refund_status",
    "TEXT NOT NULL DEFAULT 'not_required' CHECK (refund_status IN ('not_required', 'pending', 'succeeded', 'failed'))",
  );
  addColumnIfMissing(database, "bookings", "cancelled_at", "INTEGER");
  addColumnIfMissing(database, "bookings", "cancellation_reason", "TEXT");
  addColumnIfMissing(database, "bookings", "checked_in_at", "INTEGER");
  addColumnIfMissing(
    database,
    "bookings",
    "waitlist_handoff_status",
    "TEXT NOT NULL DEFAULT 'completed' CHECK (waitlist_handoff_status IN ('pending', 'completed'))",
  );
  addColumnIfMissing(
    database,
    "waitlist_entries",
    "handoff_status",
    "TEXT NOT NULL DEFAULT 'completed' CHECK (handoff_status IN ('pending', 'completed'))",
  );

  const now = Date.now();

  database
    .prepare(
      `
    UPDATE bookings
    SET created_at = ?,
        expires_at = ?
    WHERE created_at = 0
  `,
    )
    .run(now, now + config.bookingHoldMs);
}

export function createDatabase(
  path = process.env.DATABASE_PATH || "data/ticketing.db",
) {
  if (path !== ":memory:") {
    mkdirSync(dirname(path), { recursive: true });
  }
  const database = new DatabaseSync(path);

  database.exec("PRAGMA foreign_keys = ON");

  const schema = readFileSync(schemaPath, "utf8");
  database.exec(schema);
  if (path !== ":memory:") {
    database.exec("PRAGMA journal_mode = WAL");
    database.exec("PRAGMA busy_timeout = 5000");
  }

  migrateDatabase(database);

  database.exec(`
    CREATE INDEX IF NOT EXISTS idx_events_organizer_id
    ON events(organizer_id)
  `);

  return database;
}
