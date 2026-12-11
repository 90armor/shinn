import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { activityEntrySchema } from "@/features/activity/schema";

// The migration that moves MMK/KHR from 1/100 units to whole units. Old
// amounts round half up, with a floor of 1 (an amount is always > 0).
const MIGRATION = "20261211090000_mmk_khr_whole_units";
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

function addGroup(currency: string) {
  const groupId = randomUUID();
  sqlite
    .prepare(`INSERT INTO "Group" (id, name, currency) VALUES (?, ?, ?)`)
    .run(groupId, `${currency} group`, currency);
  const [a, b] = [randomUUID(), randomUUID()];
  const member = sqlite.prepare(
    `INSERT INTO "Member" (id, groupId, name, nameKey) VALUES (?, ?, ?, ?)`,
  );
  member.run(a, groupId, "Aung", "aung");
  member.run(b, groupId, "Bo Bo", "bo bo");
  return { groupId, a, b };
}

function addExpense(group: ReturnType<typeof addGroup>, amount: bigint) {
  const id = randomUUID();
  sqlite
    .prepare(
      `INSERT INTO "Expense" (id, groupId, payerId, amount) VALUES (?, ?, ?, ?)`,
    )
    .run(id, group.groupId, group.a, amount);
  return id;
}

function addSettlement(group: ReturnType<typeof addGroup>, amount: bigint) {
  const id = randomUUID();
  sqlite
    .prepare(
      `INSERT INTO "Settlement" (id, groupId, fromId, toId, amount) VALUES (?, ?, ?, ?, ?)`,
    )
    .run(id, group.groupId, group.b, group.a, amount);
  return id;
}

function addActivity(groupId: string, kind: string, data: unknown) {
  const id = randomUUID();
  sqlite
    .prepare(
      `INSERT INTO "Activity" (id, groupId, kind, data) VALUES (?, ?, ?, ?)`,
    )
    .run(id, groupId, kind, JSON.stringify(data));
  return id;
}

const amountOf = (table: "Expense" | "Settlement", id: string): bigint =>
  sqlite
    .prepare(`SELECT amount FROM "${table}" WHERE id = ?`)
    .safeIntegers()
    .pluck()
    .get(id) as bigint;

const activityData = (id: string): unknown =>
  JSON.parse(
    sqlite
      .prepare(`SELECT data FROM "Activity" WHERE id = ?`)
      .pluck()
      .get(id) as string,
  );

const migrate = () => sqlite.exec(migrationSql(MIGRATION));

// [1/100 units before, whole units after]: half up, floor 1.
const ROUNDING: [bigint, bigint][] = [
  [3333n, 33n], // 33.33
  [3350n, 34n], // 33.50 rounds up
  [3349n, 33n], // 33.49
  [100n, 1n], // 1.00
  [50n, 1n], // 0.50
  [40n, 1n], // 0.40: would be 0, kept at 1
  [1n, 1n], // 0.01
  [999_999_999_999n, 10_000_000_000n], // the old cap, 9,999,999,999.99
];

describe(`migration ${MIGRATION}`, () => {
  it.each(["MMK", "KHR"])(
    "%s: expense and settlement amounts become whole units, rounded half up, at least 1",
    (currency) => {
      const group = addGroup(currency);
      const rows = ROUNDING.map(([before, after]) => ({
        expense: addExpense(group, before),
        settlement: addSettlement(group, before),
        after,
      }));

      migrate();

      for (const { expense, settlement, after } of rows) {
        expect(amountOf("Expense", expense)).toBe(after);
        expect(amountOf("Settlement", settlement)).toBe(after);
      }
    },
  );

  it("leaves USD amounts unchanged", () => {
    const group = addGroup("USD");
    const ids = ROUNDING.map(([before]) => ({
      expense: addExpense(group, before),
      settlement: addSettlement(group, before),
      before,
    }));

    migrate();

    for (const { expense, settlement, before } of ids) {
      expect(amountOf("Expense", expense)).toBe(before);
      expect(amountOf("Settlement", settlement)).toBe(before);
    }
  });

  it("rewrites every amount in MMK/KHR activity data, still as a string the activity schema reads", () => {
    const group = addGroup("MMK");
    const expense = {
      description: "Dinner",
      payer: "Aung",
      participantCount: 2,
    };
    const ids = {
      added: addActivity(group.groupId, "expense.added", {
        ...expense,
        amount: "3333",
      }),
      updated: addActivity(group.groupId, "expense.updated", {
        ...expense,
        amount: "3350",
        before: { description: null, amount: "40" },
      }),
      deleted: addActivity(group.groupId, "expense.deleted", {
        ...expense,
        amount: "999999999999",
      }),
      recorded: addActivity(group.groupId, "payment.recorded", {
        from: "Bo Bo",
        to: "Aung",
        amount: "1667",
      }),
      undone: addActivity(group.groupId, "payment.undone", {
        from: "Bo Bo",
        to: "Aung",
        amount: "50",
      }),
      member: addActivity(group.groupId, "member.added", { name: "Aung" }),
    };

    migrate();

    expect(activityData(ids.added)).toEqual({ ...expense, amount: "33" });
    expect(activityData(ids.updated)).toEqual({
      ...expense,
      amount: "34",
      before: { description: null, amount: "1" },
    });
    expect(activityData(ids.deleted)).toEqual({
      ...expense,
      amount: "10000000000",
    });
    expect(activityData(ids.recorded)).toEqual({
      from: "Bo Bo",
      to: "Aung",
      amount: "17",
    });
    expect(activityData(ids.undone)).toEqual({
      from: "Bo Bo",
      to: "Aung",
      amount: "1",
    });
    expect(activityData(ids.member)).toEqual({ name: "Aung" });

    for (const [key, id] of Object.entries(ids)) {
      const kind = sqlite
        .prepare(`SELECT kind FROM "Activity" WHERE id = ?`)
        .pluck()
        .get(id);
      const parsed = activityEntrySchema.safeParse({
        kind,
        data: activityData(id),
      });
      expect(parsed.success, key).toBe(true);
    }
  });

  it("leaves USD activity data unchanged", () => {
    const group = addGroup("USD");
    const data = {
      description: "Taxi",
      payer: "Aung",
      participantCount: 2,
      amount: "3333",
      before: { description: null, amount: "40" },
    };
    const id = addActivity(group.groupId, "expense.updated", data);

    migrate();

    expect(activityData(id)).toEqual(data);
  });

  // The app never stores these (activity service: "Nothing unreadable is ever
  // stored"), but reads treat them as unreadable rows (entry: null). The
  // migration must neither fail on them (a failed migrate deploy stops the
  // runner from starting) nor turn them into readable entries.
  it("leaves unreadable MMK activity rows as they are and still migrates the rest", () => {
    const group = addGroup("MMK");
    const raw = (kind: string, data: string) => {
      const id = randomUUID();
      sqlite
        .prepare(
          `INSERT INTO "Activity" (id, groupId, kind, data) VALUES (?, ?, ?, ?)`,
        )
        .run(id, group.groupId, kind, data);
      return id;
    };
    const rawData = (id: string) =>
      sqlite
        .prepare(`SELECT data FROM "Activity" WHERE id = ?`)
        .pluck()
        .get(id);
    const unreadable = [
      raw("expense.added", "{not json"),
      // expense.updated also reaches the before.amount UPDATE.
      raw("expense.updated", "{not json"),
      raw("expense.updated", "[1, 2]"),
      raw(
        "payment.recorded",
        JSON.stringify({ from: "Bo Bo", to: "Aung", amount: "1.5" }),
      ),
      raw(
        "payment.undone",
        JSON.stringify({ from: "Bo Bo", to: "Aung", amount: "abc" }),
      ),
      raw(
        "expense.deleted",
        JSON.stringify({
          description: null,
          payer: "Aung",
          participantCount: 1,
          amount: 3333,
        }),
      ),
      raw(
        "expense.added",
        JSON.stringify({
          description: null,
          payer: "Aung",
          participantCount: 1,
          amount: "",
        }),
      ),
    ];
    const before = unreadable.map(rawData);
    // A readable amount with an unreadable before.amount: only the readable one changes.
    const mixed = addActivity(group.groupId, "expense.updated", {
      description: "Dinner",
      payer: "Aung",
      participantCount: 2,
      amount: "3333",
      before: { description: null, amount: "x" },
    });
    const good = addActivity(group.groupId, "payment.recorded", {
      from: "Bo Bo",
      to: "Aung",
      amount: "1667",
    });

    expect(migrate).not.toThrow();

    expect(unreadable.map(rawData)).toEqual(before);
    expect(activityData(mixed)).toEqual({
      description: "Dinner",
      payer: "Aung",
      participantCount: 2,
      amount: "33",
      before: { description: null, amount: "x" },
    });
    expect(activityData(good)).toEqual({
      from: "Bo Bo",
      to: "Aung",
      amount: "17",
    });
  });
});
