import readline from "node:readline/promises";
import { StringDecoder } from "node:string_decoder";
import { stdin, stdout } from "node:process";
import { createDatabase } from "../src/db/connection.js";
import { createSqliteRepository } from "../src/repositories/sqlite.js";
import { verifyExistingApplicationDatabase } from "./staff-provisioning-database.js";
import {
  createAuthService,
  normalizeAccountEmail,
  validateAccountPassword,
} from "../src/services/authService.js";

function readHiddenPassword() {
  return new Promise((resolve, reject) => {
    let password = "";
    const decoder = new StringDecoder("utf8");
    const finish = (error) => {
      stdin.removeListener("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
      if (error) reject(error);
      else resolve(password);
    };
    const onData = (chunk) => {
      for (const character of decoder.write(chunk)) {
        if (character === "\u0003") {
          finish(new Error("Password entry cancelled."));
          return;
        }
        if (character === "\r" || character === "\n") {
          finish();
          return;
        }
        if (character === "\u0004") {
          finish(new Error("Password entry cancelled."));
          return;
        }
        if (character === "\u007f" || character === "\b") {
          password = Array.from(password).slice(0, -1).join("");
          continue;
        }
        if (password.length >= 1024) {
          finish(new Error("Password must be at most 1024 characters."));
          return;
        }
        password += character;
      }
    };

    try {
      stdin.setRawMode(true);
      stdin.resume();
      stdin.on("data", onData);
      stdout.write("Password (input hidden): ");
    } catch (error) {
      reject(new Error(`Could not start hidden password input: ${error.message}`));
    }
  });
}

async function main() {
  if (!stdin.isTTY || !stdout.isTTY || typeof stdin.setRawMode !== "function") {
    throw new Error("Run this command directly in an interactive terminal.");
  }
  if (process.argv.length > 2) {
    throw new Error(
      "This command takes no arguments; account details are prompted interactively.",
    );
  }

  const databasePath = verifyExistingApplicationDatabase(
    process.env.DATABASE_PATH,
  );
  stdout.write(`Existing database: ${databasePath}\n`);

  const prompts = readline.createInterface({ input: stdin, output: stdout });
  let confirmed;
  let name;
  let email;
  try {
    confirmed = await prompts.question(
      "Provision staff in this database? Type yes to continue: ",
    );
    if (confirmed.trim().toLowerCase() !== "yes") {
      throw new Error("Provisioning cancelled.");
    }
    name = await prompts.question("Staff member name: ");
    email = normalizeAccountEmail(
      await prompts.question("Staff member email: "),
    );
  } finally {
    prompts.close();
  }

  const password = await readHiddenPassword();
  validateAccountPassword(password);

  // This is the first writable database open. The path was explicitly supplied,
  // resolved, confirmed, and checked read-only as an existing app database.
  const db = createDatabase(databasePath);
  try {
    const authService = createAuthService(createSqliteRepository(db));
    const user = await authService.provisionStaff({ name, email, password });
    stdout.write(`Staff account created for ${user.email} (id: ${user.id}).\n`);
  } finally {
    db.close();
  }
}

main().catch((error) => {
  console.error(`Staff provisioning failed: ${error.message}`);
  process.exitCode = 1;
});
