// Copies the hosted Turso database into a SQLite file on this computer
// (README › Hosting › Backup). Needs the Turso CLI, signed in.
// Usage: npm run db:backup
import { spawnSync } from "node:child_process";
import {
  closeSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { BACKUP_KEEP_DAYS } from "../src/lib/retention.ts";
import { saveBackup } from "../src/server/tursoBackup.ts";

/** The live database: change it after restoring into a new one. */
const DATABASE = "shinn";

/** The dump goes to a file first: a pipe would stop at Node's 1 MB limit. */
function dumpDatabase() {
  const work = mkdtempSync(join(tmpdir(), "shinn-dump-"));
  try {
    const path = join(work, "dump.sql");
    const out = openSync(path, "wx", 0o600);
    const run = spawnSync("turso", ["db", "shell", DATABASE, ".dump"], {
      stdio: ["ignore", out, "inherit"],
    });
    closeSync(out);
    if (run.error?.code === "ENOENT") {
      throw new Error("The Turso CLI is not installed (README › Hosting)");
    }
    if (run.error) throw run.error;
    if (run.status !== 0) {
      throw new Error("The Turso CLI failed. Signed in? Try: turso auth login");
    }
    return readFileSync(path, "utf8");
  } finally {
    rmSync(work, { recursive: true });
  }
}

try {
  // Always this folder, outside the repo (public): the 30 days on the About
  // page hold only if every backup is where the next run looks.
  const folder = join(homedir(), "Shinn-backups");
  const { file, groups, expenses, removed } = saveBackup(
    dumpDatabase(),
    folder,
    new Date(),
    BACKUP_KEEP_DAYS,
  );
  console.log(`[backup] saved ${file}: ${groups} groups, ${expenses} expenses`);
  for (const name of removed) {
    console.log(
      `[backup] removed ${name}, older than ${BACKUP_KEEP_DAYS} days`,
    );
  }
} catch (error) {
  console.error(`[backup] ${error.message}`);
  if (error.cause) console.error(`[backup] ${error.cause.message}`);
  process.exitCode = 1;
}
