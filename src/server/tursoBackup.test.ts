import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkBackupFolder, removeOldBackups, saveBackup } from "./tursoBackup";

const NOW = new Date("2026-12-28T08:55:16.123Z");

// The shape `turso db shell <name> .dump` prints.
const GROUP = `CREATE TABLE IF NOT EXISTS "Group" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL);`;
const EXPENSE = `CREATE TABLE IF NOT EXISTS "Expense" ("id" TEXT NOT NULL PRIMARY KEY, "groupId" TEXT NOT NULL REFERENCES "Group" ("id"));`;
const dumpOf = (...statements: string[]) =>
  [
    "PRAGMA foreign_keys=OFF;",
    "BEGIN TRANSACTION;",
    ...statements,
    "COMMIT;",
    "",
  ].join("\n");

// The child table comes first: a dump lists tables in the order they were made.
const GOOD = dumpOf(
  EXPENSE,
  `INSERT INTO Expense VALUES('e1','g1');`,
  GROUP,
  `INSERT INTO "Group" VALUES('g1','ပုဂံခရီး; COMMIT;');`,
  `INSERT INTO "Group" VALUES('g2','Office');`,
);

let root: string;
let folder: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "shinn-backup-test-"));
  folder = join(root, "backups");
});
afterEach(() => rmSync(root, { recursive: true }));

const files = () => {
  try {
    return readdirSync(folder);
  } catch {
    return [];
  }
};

describe("saveBackup", () => {
  it("writes a SQLite file with the same rows, and counts them", () => {
    const saved = saveBackup(GOOD, folder, NOW);
    expect(saved).toEqual({
      file: join(folder, "shinn-20261228T085516Z.db"),
      groups: 2,
      expenses: 1,
    });
    const db = new Database(saved.file, { readonly: true });
    expect(db.prepare('SELECT name FROM "Group" ORDER BY id').all()).toEqual([
      { name: "ပုဂံခရီး; COMMIT;" },
      { name: "Office" },
    ]);
    db.close();
    expect(files()).toEqual(["shinn-20261228T085516Z.db"]);
  });

  // Turso's server writes the dump: do not count on its first line.
  it("loads tables in any order, also without the dump's own PRAGMA", () => {
    const dump = GOOD.replace("PRAGMA foreign_keys=OFF;\n", "");
    expect(saveBackup(dump, folder, NOW).groups).toBe(2);
  });

  it.each([
    ["cut between two statements", GOOD.slice(0, GOOD.lastIndexOf("COMMIT;"))],
    ["cut inside a statement", GOOD.slice(0, GOOD.indexOf("Office"))],
    // The value holds a line that looks like the end.
    [
      "cut inside a text that holds the end's words",
      `${GOOD.slice(0, GOOD.indexOf("Office"))}\nCOMMIT;`,
    ],
    ["empty", ""],
    ["an error page instead of a dump", "unauthorized\n"],
  ])("refuses a dump that is not whole: %s", (_, dump) => {
    expect(() => saveBackup(dump, folder, NOW)).toThrow(
      /not a whole database dump/,
    );
    expect(files()).toEqual([]);
  });

  it("refuses a row whose parent is missing", () => {
    const dump = dumpOf(
      GROUP,
      EXPENSE,
      `INSERT INTO Expense VALUES('e1','g9');`,
    );
    expect(() => saveBackup(dump, folder, NOW)).toThrow(
      /foreign_key_check found 1/,
    );
    expect(files()).toEqual([]);
  });

  it("refuses a database whose rows break its own rules", () => {
    const dump = dumpOf(
      EXPENSE,
      `CREATE TABLE "Group" ("id" TEXT PRIMARY KEY, "name" TEXT CHECK (name <> ''));`,
      "PRAGMA ignore_check_constraints=ON;",
      `INSERT INTO "Group" VALUES('g1','');`,
    );
    expect(() => saveBackup(dump, folder, NOW)).toThrow(/integrity_check/);
    expect(files()).toEqual([]);
  });

  it("refuses a database that is not Shinn's", () => {
    const dump = dumpOf(`CREATE TABLE "Other" ("id" TEXT);`);
    expect(() => saveBackup(dump, folder, NOW)).toThrow(/no Group table/);
    expect(files()).toEqual([]);
  });

  it("never writes over a backup that is already there", () => {
    const { file } = saveBackup(GOOD, folder, NOW);
    const before = readFileSync(file);
    const other = dumpOf(GROUP, EXPENSE);
    expect(() => saveBackup(other, folder, NOW)).toThrow(/EEXIST/);
    expect(readFileSync(file).equals(before)).toBe(true);
  });
});

describe("checkBackupFolder", () => {
  it("refuses the repo, a folder in it, and a link into it", () => {
    const repo = join(root, "shinn");
    mkdirSync(join(repo, "data"), { recursive: true });
    symlinkSync(join(repo, "data"), join(root, "link"));
    for (const inside of [
      repo,
      join(repo, "data"),
      join(repo, "not", "made", "yet"),
      join(root, "link"),
      join(root, "link", "deeper"),
    ]) {
      expect(() => checkBackupFolder(inside, repo), inside).toThrow(
        /inside the repo/,
      );
    }
  });

  it("allows a folder next to the repo, also one not made yet", () => {
    const repo = join(root, "shinn");
    mkdirSync(repo);
    expect(() => checkBackupFolder(folder, repo)).not.toThrow();
    expect(() => checkBackupFolder(join(root, "shinn-b"), repo)).not.toThrow();
  });
});

describe("removeOldBackups", () => {
  it("removes its own files older than the kept days, nothing else", () => {
    mkdirSync(folder);
    const keep = [
      "shinn-20261128T085517Z.db", // 1 second younger than 30 days
      "shinn-20261228T085516Z.db",
      "shinn-20260101T000000Z.db.txt",
      "my-shinn-20260101T000000Z.db",
      "shinn-old.db",
      "photos.zip",
    ];
    const old = ["shinn-20260101T000000Z.db", "shinn-20261128T085515Z.db"];
    for (const name of [...keep, ...old]) writeFileSync(join(folder, name), "");

    expect(removeOldBackups(folder, NOW, 30)).toEqual(old);
    expect(files().sort()).toEqual([...keep].sort());
  });
});
