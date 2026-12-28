import {
  chmodSync,
  constants,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  unlinkSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";

const DAY_MS = 24 * 60 * 60 * 1000;

/** `shinn-20261228T085516Z.db`: the moment it was made, in UTC. */
const FILE_NAME = /^shinn-(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z\.db$/;

const fileName = (now: Date) =>
  `shinn-${now
    .toISOString()
    .replace(/\.\d+Z$/, "Z")
    .replace(/[-:]/g, "")}.db`;

/** Loads the dump into a new file; throws unless all of it is there. */
function loadDump(dump: string, file: string): void {
  // The Turso CLI prints an error page or half a dump and still exits 0
  // (1.0.34), so only the text says whether it is whole.
  const notWhole = "This is not a whole database dump; nothing was saved";
  if (!dump.trimEnd().endsWith("\nCOMMIT;")) throw new Error(notWhole);

  const db = new Database(file);
  try {
    // A dump lists tables in the order they were made, not parents first.
    db.pragma("foreign_keys = OFF");
    try {
      db.exec(dump);
    } catch (cause) {
      throw new Error(notWhole, { cause });
    }
  } finally {
    db.close();
  }
}

/** Throws unless the file is a sound Shinn database; returns its counts. */
function checkDatabase(file: string): { groups: number; expenses: number } {
  // Not readonly: SQLite then skips CHECK rules in integrity_check (3.53.2).
  const db = new Database(file);
  try {
    const integrity = db.pragma("integrity_check", { simple: true });
    if (integrity !== "ok") {
      throw new Error(`integrity_check: ${String(integrity)}`);
    }
    const orphans = db.prepare("PRAGMA foreign_key_check").all();
    if (orphans.length > 0) {
      throw new Error(
        `foreign_key_check found ${orphans.length} rows whose parent is missing`,
      );
    }
    const isShinn = db
      .prepare(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'Group'",
      )
      .get();
    if (!isShinn) throw new Error("There is no Group table in this database");

    const count = (table: "Group" | "Expense") =>
      Number(db.prepare(`SELECT count(*) FROM "${table}"`).pluck().get());
    return { groups: count("Group"), expenses: count("Expense") };
  } finally {
    db.close();
  }
}

/**
 * Deletes this script's own backups older than `keepDays` and returns their
 * names. The age comes from the name; any other file is left alone.
 */
function removeOldBackups(
  folder: string,
  now: Date,
  keepDays: number,
): string[] {
  const cutoff = now.getTime() - keepDays * DAY_MS;
  const old = readdirSync(folder)
    .filter((name) => {
      const parts = FILE_NAME.exec(name);
      if (!parts) return false;
      const [, year, month, day, hour, minute, second] = parts;
      const made = Date.parse(
        `${year}-${month}-${day}T${hour}:${minute}:${second}Z`,
      );
      return made < cutoff;
    })
    .sort();
  for (const name of old) unlinkSync(join(folder, name));
  return old;
}

/**
 * Turns what `turso db shell <name> .dump` printed into a checked SQLite file
 * in `folder`. It is built in a temporary folder and copied only when every
 * check passed, so a file in `folder` is always a good one. Only then are its
 * own backups older than `keepDays` removed.
 */
export function saveBackup(
  dump: string,
  folder: string,
  now: Date,
  keepDays: number,
): { file: string; groups: number; expenses: number; removed: string[] } {
  const work = mkdtempSync(join(tmpdir(), "shinn-backup-"));
  try {
    const built = join(work, "backup.db");
    loadDump(dump, built);
    const counts = checkDatabase(built);

    // Only this user of the computer can open it: it holds people's names.
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const file = join(folder, fileName(now));
    copyFileSync(built, file, constants.COPYFILE_EXCL);
    chmodSync(file, 0o600);
    return {
      file,
      ...counts,
      removed: removeOldBackups(folder, now, keepDays),
    };
  } finally {
    rmSync(work, { recursive: true });
  }
}
