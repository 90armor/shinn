import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// The migration that adds Expense.date (a "YYYY-MM-DD" calendar date). SQLite
// cannot add a NOT NULL column without a default, so the table is rebuilt;
// existing rows get the UTC day of their createdAt.
const MIGRATION = "20261211100000_add_expense_date";
const MIGRATIONS_DIR = join(process.cwd(), "prisma", "migrations");

const migrationSql = (dir: string) =>
  readFileSync(join(MIGRATIONS_DIR, dir, "migration.sql"), "utf8");

let sqlite: Database.Database;

beforeEach(() => {
  // In memory: every migration before this one, as a DB that existed before it.
  sqlite = new Database(":memory:");
  const dirs = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  expect(dirs).toContain(MIGRATION);
  for (const dir of dirs.filter((name) => name < MIGRATION)) {
    sqlite.exec(migrationSql(dir));
  }
});

afterEach(() => {
  sqlite.close();
});

function addGroup() {
  const groupId = randomUUID();
  sqlite
    .prepare(`INSERT INTO "Group" (id, name, currency) VALUES (?, ?, ?)`)
    .run(groupId, "Trip", "USD");
  const [a, b] = [randomUUID(), randomUUID()];
  const member = sqlite.prepare(
    `INSERT INTO "Member" (id, groupId, name, nameKey) VALUES (?, ?, ?, ?)`,
  );
  member.run(a, groupId, "Aung", "aung");
  member.run(b, groupId, "Bo Bo", "bo bo");
  return { groupId, a, b };
}

/** An expense shared by both members; createdAt null -> the column default. */
function addExpense(
  group: ReturnType<typeof addGroup>,
  createdAt: string | null,
) {
  const id = randomUUID();
  if (createdAt === null) {
    sqlite
      .prepare(
        `INSERT INTO "Expense" (id, groupId, payerId, amount, description) VALUES (?, ?, ?, ?, ?)`,
      )
      .run(id, group.groupId, group.a, 1250n, "Dinner");
  } else {
    sqlite
      .prepare(
        `INSERT INTO "Expense" (id, groupId, payerId, amount, description, createdAt) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(id, group.groupId, group.a, 1250n, "Dinner", createdAt);
  }
  const participant = sqlite.prepare(
    `INSERT INTO "ExpenseParticipant" (expenseId, memberId) VALUES (?, ?)`,
  );
  participant.run(id, group.a);
  participant.run(id, group.b);
  return id;
}

const COLUMNS = "id, groupId, payerId, amount, description, createdAt";

/** The row without `date` (before the migration there is none), or with it. */
const row = (id: string, withDate = true) =>
  sqlite
    .prepare(
      `SELECT ${withDate ? `${COLUMNS}, date` : COLUMNS} FROM "Expense" WHERE id = ?`,
    )
    .safeIntegers()
    .get(id) as Record<string, unknown>;

const migrate = () => sqlite.exec(migrationSql(MIGRATION));

describe(`migration ${MIGRATION}`, () => {
  it("fills date with the UTC day of createdAt, in both stored forms, and keeps every other column", () => {
    const group = addGroup();
    // How Prisma (better-sqlite3 adapter) writes createdAt: ISO text in UTC.
    // 20:46 UTC is already the next day in Myanmar: the UTC day is kept.
    const prisma = addExpense(group, "2026-11-30T20:46:48.960+00:00");
    // The SQL default, CURRENT_TIMESTAMP: "YYYY-MM-DD HH:MM:SS" in UTC.
    const sqlDefault = addExpense(group, null);
    const before = {
      prisma: row(prisma, false),
      sqlDefault: row(sqlDefault, false),
    };

    migrate();

    expect(row(prisma)).toEqual({ ...before.prisma, date: "2026-11-30" });
    expect(row(sqlDefault)).toEqual({
      ...before.sqlDefault,
      date: String(before.sqlDefault.createdAt).slice(0, 10),
    });
    expect(row(sqlDefault).date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("keeps the participants, the foreign keys and the indexes", () => {
    const group = addGroup();
    const expense = addExpense(group, "2026-12-01T00:00:00.000+00:00");

    migrate();

    expect(
      sqlite
        .prepare(
          `SELECT memberId FROM "ExpenseParticipant" WHERE expenseId = ? ORDER BY memberId`,
        )
        .pluck()
        .all(expense),
    ).toEqual([group.a, group.b].sort());
    expect(sqlite.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(sqlite.pragma("foreign_keys", { simple: true })).toBe(1);
    // Still enforced on the rebuilt table: an unknown payer is rejected.
    expect(() =>
      sqlite
        .prepare(
          `INSERT INTO "Expense" (id, groupId, payerId, amount, date) VALUES (?, ?, ?, ?, ?)`,
        )
        .run(randomUUID(), group.groupId, randomUUID(), 1n, "2026-12-01"),
    ).toThrow(/FOREIGN KEY/);
    expect(
      sqlite
        .prepare(
          `SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'Expense' AND name NOT LIKE 'sqlite_%' ORDER BY name`,
        )
        .pluck()
        .all(),
    ).toEqual(["Expense_groupId_idx", "Expense_payerId_idx"]);
  });

  it("makes date required for new rows", () => {
    const group = addGroup();
    migrate();
    expect(() =>
      sqlite
        .prepare(
          `INSERT INTO "Expense" (id, groupId, payerId, amount) VALUES (?, ?, ?, ?)`,
        )
        .run(randomUUID(), group.groupId, group.a, 1n),
    ).toThrow(/NOT NULL/);
  });
});
