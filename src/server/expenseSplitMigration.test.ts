import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// The migration that adds the split: Expense.splitMode ("equal" | "exact" |
// "shares") and ExpenseParticipant.value (null for equal; minor units for
// exact; a share count for shares). Added columns, no table rebuild: every
// existing expense reads as equal with null values.
const MIGRATION = "20261212090000_add_expense_split";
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

/** A group with two members and one expense they share. */
function addExpense() {
  const groupId = randomUUID();
  sqlite
    .prepare(`INSERT INTO "Group" (id, name, currency) VALUES (?, ?, ?)`)
    .run(groupId, "Trip", "MMK");
  const [a, b] = [randomUUID(), randomUUID()];
  const member = sqlite.prepare(
    `INSERT INTO "Member" (id, groupId, name, nameKey) VALUES (?, ?, ?, ?)`,
  );
  member.run(a, groupId, "Aung", "aung");
  member.run(b, groupId, "Bo Bo", "bo bo");
  const id = randomUUID();
  sqlite
    .prepare(
      `INSERT INTO "Expense" (id, groupId, payerId, amount, description, date) VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(id, groupId, a, 1250n, "Dinner", "2026-12-01");
  const participant = sqlite.prepare(
    `INSERT INTO "ExpenseParticipant" (expenseId, memberId) VALUES (?, ?)`,
  );
  participant.run(id, a);
  participant.run(id, b);
  return { id, a, b };
}

const columns = (table: string) =>
  sqlite.prepare(`PRAGMA table_info("${table}")`).all() as {
    name: string;
    type: string;
    notnull: number;
    dflt_value: string | null;
  }[];

const migrate = () => sqlite.exec(migrationSql(MIGRATION));

describe(`migration ${MIGRATION}`, () => {
  it("adds Expense.splitMode (TEXT NOT NULL DEFAULT 'equal') and ExpenseParticipant.value (nullable BIGINT)", () => {
    migrate();

    expect(columns("Expense").find((c) => c.name === "splitMode")).toEqual(
      expect.objectContaining({
        type: "TEXT",
        notnull: 1,
        dflt_value: "'equal'",
      }),
    );
    expect(
      columns("ExpenseParticipant").find((c) => c.name === "value"),
    ).toEqual(
      expect.objectContaining({ type: "BIGINT", notnull: 0, dflt_value: null }),
    );
  });

  it("an existing expense reads as equal, with null values, and keeps every other column", () => {
    const { id, a, b } = addExpense();
    const before = sqlite
      .prepare(`SELECT * FROM "Expense" WHERE id = ?`)
      .safeIntegers()
      .get(id) as Record<string, unknown>;

    migrate();

    expect(
      sqlite
        .prepare(`SELECT * FROM "Expense" WHERE id = ?`)
        .safeIntegers()
        .get(id),
    ).toEqual({ ...before, splitMode: "equal" });
    expect(
      sqlite
        .prepare(
          `SELECT memberId, value FROM "ExpenseParticipant" WHERE expenseId = ? ORDER BY memberId`,
        )
        .all(id),
    ).toEqual([a, b].sort().map((memberId) => ({ memberId, value: null })));
    expect(sqlite.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
  });
});
