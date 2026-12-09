import { DatabaseSync } from "node:sqlite";
import { realpathSync, statSync } from "node:fs";
import path from "node:path";

// These columns are present in the application's pre-migration schema. Columns
// added by migrateDatabase() are deliberately omitted so older app databases
// can still be recognized before the writable initializer upgrades them.
const REQUIRED_TABLE_COLUMNS = {
  users: ["id", "name", "email"],
  events: ["id", "title", "city", "venue", "starts_at", "status"],
  ticket_tiers: [
    "id",
    "event_id",
    "name",
    "price_cents",
    "capacity",
    "sold",
  ],
  bookings: [
    "id",
    "reference",
    "tier_id",
    "customer",
    "quantity",
    "total_cents",
    "status",
  ],
};

// The current schema creates this table for databases that predate waitlists,
// so its absence is compatible. If present, its original columns must match.
const OPTIONAL_TABLE_COLUMNS = {
  waitlist_entries: [
    "id",
    "tier_id",
    "user_id",
    "quantity",
    "status",
    "created_at",
  ],
};

function assertApplicationSchema(database) {
  const existingTables = new Set(
    database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
      .all()
      .map((row) => row.name),
  );
  const tablesToCheck = [
    ...Object.entries(REQUIRED_TABLE_COLUMNS),
    ...Object.entries(OPTIONAL_TABLE_COLUMNS).filter(([table]) =>
      existingTables.has(table),
    ),
  ];

  for (const [table, requiredColumns] of tablesToCheck) {
    const exists = database
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(table);
    if (!exists) {
      throw new Error(
        `The selected file is not a compatible ticketing database (missing ${table} table).`,
      );
    }

    const columns = new Set(
      database
        .prepare(`PRAGMA table_info(${table})`)
        .all()
        .map((column) => column.name),
    );
    const missingColumn = requiredColumns.find((column) => !columns.has(column));
    if (missingColumn) {
      throw new Error(
        `The selected file is not a compatible ticketing database (missing ${table}.${missingColumn}).`,
      );
    }
  }
}

export function verifyExistingApplicationDatabase(configuredPath) {
  if (!configuredPath || !configuredPath.trim()) {
    throw new Error(
      "Set DATABASE_PATH to the absolute path of the existing application database.",
    );
  }
  if (configuredPath === ":memory:" || !path.isAbsolute(configuredPath)) {
    throw new Error("DATABASE_PATH must be an absolute file path.");
  }

  let resolvedPath;
  try {
    resolvedPath = realpathSync(configuredPath);
    if (!statSync(resolvedPath).isFile()) {
      throw new Error("not a regular file");
    }
  } catch {
    throw new Error(
      "DATABASE_PATH must point to an existing regular database file.",
    );
  }

  let inspection;
  try {
    inspection = new DatabaseSync(resolvedPath, { readOnly: true });
  } catch {
    throw new Error(
      "DATABASE_PATH must point to a readable SQLite ticketing database.",
    );
  }

  try {
    assertApplicationSchema(inspection);
  } finally {
    inspection.close();
  }

  return resolvedPath;
}
