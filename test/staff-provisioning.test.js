import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { createDatabase } from "../src/db/connection.js";
import { createSqliteRepository } from "../src/repositories/sqlite.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createAuthService } from "../src/services/authService.js";
import { verifyPassword } from "../src/lib/password.js";
import { verifyExistingApplicationDatabase } from "../scripts/staff-provisioning-database.js";

const applicationColumns = {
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
  waitlist_entries: [
    "id",
    "tier_id",
    "user_id",
    "quantity",
    "status",
    "created_at",
  ],
};

function createDatabaseFixture(
  path,
  { tables = Object.keys(applicationColumns), omitColumn } = {},
) {
  const db = new DatabaseSync(path);
  try {
    for (const table of tables) {
      const columns = applicationColumns[table].filter(
        (column) => !(omitColumn?.table === table && omitColumn.column === column),
      );
      db.exec(
        `CREATE TABLE ${table} (${columns.map((column) => `${column} TEXT`).join(", ")})`,
      );
    }
  } finally {
    db.close();
  }
  return path;
}

function listDatabaseSchema(path) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    return db
      .prepare(
        "SELECT type, name, sql FROM sqlite_master ORDER BY type, name",
      )
      .all()
  } finally {
    db.close();
  }
}

function listDatabaseTables(path) {
  return listDatabaseSchema(path)
    .filter((item) => item.type === "table")
    .map((item) => item.name);
}

test("trusted provisioning creates a normalized staff account with a password hash", async () => {
  const repository = createMemoryRepository();
  const authService = createAuthService(repository);
  const password = "staff-password-123";

  const provisioned = await authService.provisionStaff({
    name: "  Check-in Staff  ",
    email: "  CHECKIN.Staff@Example.COM ",
    password,
  });
  const stored = await repository.getUserByEmail("checkin.staff@example.com");

  assert.equal(provisioned.role, "staff");
  assert.equal(provisioned.name, "Check-in Staff");
  assert.equal(provisioned.email, "checkin.staff@example.com");
  assert.equal(stored.role, "staff");
  assert.notEqual(stored.passwordHash, password);
  assert.equal(await verifyPassword(password, stored.passwordHash), true);
  assert.equal("passwordHash" in provisioned, false);
  assert.equal("token" in provisioned, false);
});

test("trusted provisioning rejects invalid emails and passwords outside the accepted length", async () => {
  const authService = createAuthService(createMemoryRepository());

  for (const email of ["", "not-an-email", "a".repeat(250) + "@example.com"]) {
    await assert.rejects(
      authService.provisionStaff({ email, password: "valid-password" }),
      { code: "VALIDATION" },
    );
  }
  for (const password of ["short", "p".repeat(1025)]) {
    await assert.rejects(
      authService.provisionStaff({ email: "staff@example.com", password }),
      { code: "VALIDATION" },
    );
  }
});

test("trusted provisioning rejects case-insensitive duplicate accounts", async () => {
  const repository = createMemoryRepository();
  const authService = createAuthService(repository);
  await repository.createUser({
    name: "Existing Attendee",
    email: "already-used@example.com",
    passwordHash: "existing-hash",
    role: "attendee",
  });

  await assert.rejects(
    authService.provisionStaff({
      email: "  ALREADY-USED@EXAMPLE.COM ",
      password: "valid-password",
    }),
    { code: "EMAIL_TAKEN" },
  );
});

test("SQLite stores provisioned staff accounts through the repository", async () => {
  const db = createDatabase(":memory:");
  try {
    const repository = createSqliteRepository(db);
    const authService = createAuthService(repository);
    const provisioned = await authService.provisionStaff({
      email: "sqlite-staff@example.com",
      password: "valid-password",
    });
    const stored = await repository.getUserByEmail(provisioned.email);

    assert.equal(stored.role, "staff");
    assert.equal(stored.name, "sqlite-staff");
    assert.equal(await verifyPassword("valid-password", stored.passwordHash), true);
    await assert.rejects(
      authService.provisionStaff({
        email: "SQLITE-STAFF@example.com",
        password: "another-valid-password",
      }),
      { code: "EMAIL_TAKEN" },
    );
  } finally {
    db.close();
  }
});

test("the CLI refuses non-interactive use before creating the configured database", () => {
  const directory = mkdtempSync(join(tmpdir(), "staff-provisioning-cli-"));
  const databasePath = join(directory, "must-not-be-created.db");
  try {
    const result = spawnSync(process.execPath, ["scripts/provision-staff.js"], {
      cwd: process.cwd(),
      encoding: "utf8",
      env: { ...process.env, DATABASE_PATH: databasePath },
    });

    assert.equal(result.status, 1);
    assert.match(result.stderr, /interactive terminal/);
    assert.doesNotMatch(result.stdout + result.stderr, /password123|valid-password/);
    assert.equal(existsSync(databasePath), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("database preflight rejects an unrelated users-only database without changing it", () => {
  const directory = mkdtempSync(join(tmpdir(), "staff-provisioning-unrelated-"));
  const databasePath = createDatabaseFixture(join(directory, "unrelated.db"), {
    tables: ["users"],
  });
  try {
    const tablesBefore = listDatabaseTables(databasePath);

    assert.throws(
      () => verifyExistingApplicationDatabase(databasePath),
      /missing events table/,
    );
    assert.deepEqual(listDatabaseTables(databasePath), tablesBefore);
    assert.deepEqual(tablesBefore, ["users"]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("database preflight rejects an application-like file with missing tables before initialization", () => {
  const directory = mkdtempSync(join(tmpdir(), "staff-provisioning-incomplete-"));
  const databasePath = createDatabaseFixture(join(directory, "incomplete.db"), {
    tables: ["users", "events", "bookings"],
  });
  try {
    const schemaBefore = listDatabaseSchema(databasePath);

    assert.throws(
      () => verifyExistingApplicationDatabase(databasePath),
      /missing ticket_tiers table/,
    );
    assert.deepEqual(listDatabaseSchema(databasePath), schemaBefore);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("database preflight rejects missing required columns without running migrations", () => {
  const directory = mkdtempSync(join(tmpdir(), "staff-provisioning-columns-"));
  const databasePath = createDatabaseFixture(join(directory, "missing-column.db"), {
    omitColumn: { table: "ticket_tiers", column: "sold" },
  });
  try {
    const schemaBefore = listDatabaseSchema(databasePath);

    assert.throws(
      () => verifyExistingApplicationDatabase(databasePath),
      /missing ticket_tiers\.sold/,
    );
    assert.deepEqual(listDatabaseSchema(databasePath), schemaBefore);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("database preflight rejects relative and missing paths without creating files", () => {
  const directory = mkdtempSync(join(tmpdir(), "staff-provisioning-paths-"));
  const relativePath = relative(process.cwd(), join(directory, "relative.db"));
  const missingPath = join(directory, "not-created", "missing.db");
  try {
    assert.throws(
      () => verifyExistingApplicationDatabase(relativePath),
      /absolute file path/,
    );
    assert.throws(
      () => verifyExistingApplicationDatabase(missingPath),
      /existing regular database file/,
    );
    assert.equal(existsSync(join(directory, "relative.db")), false);
    assert.equal(existsSync(missingPath), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("database preflight accepts the stable schema of an older app database", () => {
  const directory = mkdtempSync(join(tmpdir(), "staff-provisioning-compatible-"));
  const databasePath = createDatabaseFixture(join(directory, "build-8.db"));
  try {
    assert.equal(
      verifyExistingApplicationDatabase(databasePath),
      databasePath,
    );
    assert.deepEqual(listDatabaseTables(databasePath), [
      "bookings",
      "events",
      "ticket_tiers",
      "users",
      "waitlist_entries",
    ]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("database preflight accepts a legacy app database predating the waitlist table", () => {
  const directory = mkdtempSync(join(tmpdir(), "staff-provisioning-pre-waitlist-"));
  const databasePath = createDatabaseFixture(join(directory, "build-7.db"), {
    tables: ["users", "events", "ticket_tiers", "bookings"],
  });
  try {
    assert.equal(
      verifyExistingApplicationDatabase(databasePath),
      databasePath,
    );
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
