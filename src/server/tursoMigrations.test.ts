import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  applyMigrations,
  checkForeignKeysOn,
  tursoConfig,
} from "./tursoMigrations";

const REAL_MIGRATIONS = join(process.cwd(), "prisma", "migrations");

describe("applyMigrations", () => {
  let folder: string;
  let migrations: string;
  let url: string;

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), "shinn-migrations-"));
    migrations = join(folder, "migrations");
    mkdirSync(migrations);
    // Prisma keeps this file next to the folders; it is not a migration.
    writeFileSync(join(migrations, "migration_lock.toml"), "");
    url = `file:${join(folder, `${randomUUID()}.db`)}`;
  });

  afterEach(() => rmSync(folder, { recursive: true }));

  function addMigration(name: string, sql: string) {
    mkdirSync(join(migrations, name));
    writeFileSync(join(migrations, name, "migration.sql"), sql);
  }

  // Turso has the same SQL and the same adapter interface as a local file. A
  // new connection each time, like a new deploy.
  async function withDb<T>(
    run: (
      db: Awaited<ReturnType<PrismaBetterSqlite3["connect"]>>,
    ) => Promise<T>,
  ): Promise<T> {
    const db = await new PrismaBetterSqlite3({ url }).connect();
    try {
      return await run(db);
    } finally {
      await db.dispose();
    }
  }

  const migrate = (dir = migrations) =>
    withDb((db) => applyMigrations(db, dir));

  const read = (sql: string) =>
    withDb(async (db) => {
      const { rows } = await db.queryRaw({ sql, args: [], argTypes: [] });
      return rows;
    });

  const tables = () =>
    read("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name");

  it("builds an empty database from this repo's migrations, in order", async () => {
    const applied = await migrate(REAL_MIGRATIONS);

    expect(applied[0]).toBe("20261117031758_add_group");
    expect(applied).toEqual([...applied].sort());
    expect((await tables()).flat()).toEqual(
      expect.arrayContaining(["Group", "Member", "Expense", "DeletedGroup"]),
    );
  });

  it("runs each migration once, and a later one on the next deploy", async () => {
    addMigration("1_a", 'CREATE TABLE "a" ("id" TEXT);');
    expect(await migrate()).toEqual(["1_a"]);
    expect(await migrate()).toEqual([]);

    addMigration("2_b", 'CREATE TABLE "b" ("id" TEXT);');
    expect(await migrate()).toEqual(["2_b"]);
  });

  it("undoes a migration that fails partway, and runs it again next time", async () => {
    addMigration("1_a", 'CREATE TABLE "a" ("id" TEXT);');
    addMigration("2_b", 'CREATE TABLE "b" ("id" TEXT);\nNOT SQL;');
    await expect(migrate()).rejects.toThrow("2_b");

    expect((await tables()).flat()).toEqual(["_prisma_migrations", "a"]);

    writeFileSync(
      join(migrations, "2_b", "migration.sql"),
      'CREATE TABLE "b" ("id" TEXT);',
    );
    expect(await migrate()).toEqual(["2_b"]);
  });

  // Prisma's own record of a migration that never finished.
  it("runs a migration whose record says it did not finish", async () => {
    await migrate();
    await withDb((db) =>
      db.executeScript(
        `INSERT INTO "_prisma_migrations" ("id", "checksum", "migration_name") VALUES ('x', 'x', '1_a');`,
      ),
    );
    addMigration("1_a", 'CREATE TABLE "a" ("id" TEXT);');
    expect(await migrate()).toEqual(["1_a"]);
  });

  // Prisma's redefined tables drop the old one while other rows point at it.
  it("keeps the rows that point at a table a migration rebuilds", async () => {
    addMigration(
      "1_a",
      `CREATE TABLE "p" ("id" TEXT PRIMARY KEY);
CREATE TABLE "c" ("p" TEXT REFERENCES "p" ("id") ON DELETE RESTRICT);
INSERT INTO "p" VALUES ('x');
INSERT INTO "c" VALUES ('x');`,
    );
    addMigration(
      "2_b",
      `PRAGMA foreign_keys=OFF;
CREATE TABLE "new_p" ("id" TEXT PRIMARY KEY, "n" INTEGER);
INSERT INTO "new_p" ("id") SELECT "id" FROM "p";
DROP TABLE "p";
ALTER TABLE "new_p" RENAME TO "p";
PRAGMA foreign_keys=ON;`,
    );

    expect(await migrate()).toEqual(["1_a", "2_b"]);
    expect(await read('SELECT "p" FROM "c"')).toEqual([["x"]]);
  });

  it("accepts a database that checks foreign keys", async () => {
    await expect(withDb(checkForeignKeysOn)).resolves.toBeUndefined();
  });

  it("refuses a database that does not check foreign keys", async () => {
    await expect(
      withDb(async (db) => {
        await db.executeScript("PRAGMA foreign_keys=OFF;");
        await checkForeignKeysOn(db);
      }),
    ).rejects.toThrow("Foreign keys are off");
  });
});

describe("tursoConfig", () => {
  it("reads the URL and the token", () => {
    expect(
      tursoConfig({
        DATABASE_URL: "libsql://shinn.example",
        DATABASE_AUTH_TOKEN: "test-token",
      }),
    ).toEqual({ url: "libsql://shinn.example", authToken: "test-token" });
  });

  // On Vercel a file is lost with each deploy, so the build must stop.
  it.each([undefined, "", "file:./data/dev.db", "libsql://shinn .example"])(
    "refuses DATABASE_URL %s",
    (url) => {
      expect(() =>
        tursoConfig({ DATABASE_URL: url, DATABASE_AUTH_TOKEN: "test-token" }),
      ).toThrow("DATABASE_URL");
    },
  );

  it("refuses a token pasted with a line break", () => {
    const read = () =>
      tursoConfig({
        DATABASE_URL: "libsql://shinn.example",
        DATABASE_AUTH_TOKEN: "test-\ntoken",
      });
    expect(read).toThrow("line break");
  });

  it("refuses a missing token", () => {
    expect(() =>
      tursoConfig({ DATABASE_URL: "libsql://shinn.example" }),
    ).toThrow("DATABASE_AUTH_TOKEN");
  });
});
