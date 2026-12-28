import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { PrismaLibSql } from "@prisma/adapter-libsql/web";

/** What both SQLite adapters connect to; tests pass a local file's. */
type SqlConnection = Awaited<ReturnType<PrismaLibSql["connect"]>>;

// Prisma's own table, column for column, so `prisma migrate deploy` accepts a
// copy of this database (moving it back to a SQLite file).
const MIGRATIONS_TABLE = `CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
    "id"                    TEXT PRIMARY KEY NOT NULL,
    "checksum"              TEXT NOT NULL,
    "finished_at"           DATETIME,
    "migration_name"        TEXT NOT NULL,
    "logs"                  TEXT,
    "rolled_back_at"        DATETIME,
    "started_at"            DATETIME NOT NULL DEFAULT current_timestamp,
    "applied_steps_count"   INTEGER UNSIGNED NOT NULL DEFAULT 0
);`;

/**
 * Applies the migrations in `dir` that this database does not have yet, oldest
 * first, and returns their names. `prisma migrate deploy` can't reach Turso,
 * so this does its job there. Each migration and its record are one
 * transaction: one that fails leaves nothing behind and stops the rest.
 */
export async function applyMigrations(
  db: SqlConnection,
  dir: string,
): Promise<string[]> {
  await db.executeScript(MIGRATIONS_TABLE);
  const { rows } = await db.queryRaw({
    sql: 'SELECT "migration_name" FROM "_prisma_migrations" WHERE "finished_at" IS NOT NULL',
    args: [],
    argTypes: [],
  });
  const done = new Set(rows.map(([name]) => name));

  const pending = readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !done.has(entry.name))
    .map((entry) => entry.name)
    .sort();

  for (const name of pending) {
    const sql = readFileSync(join(dir, name, "migration.sql"), "utf8");
    const checksum = createHash("sha256").update(sql).digest("hex");
    const now = Date.now();
    try {
      // Foreign keys go off before BEGIN: SQLite ignores that pragma inside a
      // transaction, and a rebuilt table is dropped while rows point at it.
      await db.executeScript(`PRAGMA foreign_keys=OFF;
BEGIN IMMEDIATE;
${sql}
;
INSERT INTO "_prisma_migrations" ("id", "checksum", "finished_at", "migration_name", "started_at", "applied_steps_count")
VALUES ('${randomUUID()}', '${checksum}', ${now}, '${name}', ${now}, 1);
COMMIT;
PRAGMA foreign_keys=ON;`);
    } catch (error) {
      throw new Error(`Migration ${name} failed`, { cause: error });
    }
  }
  return pending;
}

/**
 * Throws unless a new connection checks foreign keys. removeMember relies on
 * them alone, and a hosted database's default is not ours to set.
 */
export async function checkForeignKeysOn(db: SqlConnection): Promise<void> {
  const { rows } = await db.queryRaw({
    sql: "PRAGMA foreign_keys",
    args: [],
    argTypes: [],
  });
  if (Number(rows[0]?.[0]) !== 1) {
    throw new Error("Foreign keys are off in this database: do not deploy");
  }
}

/** The Turso URL and token, or an error that says which one to set. */
export function tursoConfig(env: Record<string, string | undefined>): {
  url: string;
  authToken: string;
} {
  const { DATABASE_URL: url, DATABASE_AUTH_TOKEN: authToken } = env;
  if (!url?.startsWith("libsql://")) {
    throw new Error(
      "DATABASE_URL must be the Turso database's libsql:// URL (README › Hosting)",
    );
  }
  if (!authToken) {
    throw new Error("DATABASE_AUTH_TOKEN is not set (README › Hosting)");
  }
  if (/\s/.test(url) || /\s/.test(authToken)) {
    throw new Error(
      "DATABASE_URL or DATABASE_AUTH_TOKEN has a space or a line break in it",
    );
  }
  return { url, authToken };
}
