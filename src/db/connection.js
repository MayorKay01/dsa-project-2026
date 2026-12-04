import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const schemaPath = fileURLToPath(new URL("./schema.sql", import.meta.url));

export function createDatabase(
  path = process.env.DATABASE_PATH || "data/ticketing.db",
) {
  const database = new DatabaseSync(path);

  database.exec("PRAGMA foreign_keys = ON");

  const schema = readFileSync(schemaPath, "utf8");
  database.exec(schema);

  return database;
}
