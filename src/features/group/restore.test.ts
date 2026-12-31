import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listActivity } from "@/features/activity/service";
import {
  addExpense,
  deleteExpense,
  listDeletedExpenses,
  restoreExpense,
} from "@/features/expense/service";
import { addSettlement } from "@/features/settlement/service";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { createTestDb, type TestDb } from "@/server/testDb";
import { deletedGroupDataSchema } from "./schema";
import {
  createGroup,
  deleteGroup,
  getDeletedGroup,
  getGroup,
  getGroupsOverview,
  purgeDeletedGroups,
  restoreGroup,
} from "./service";

const MISSING_ID = "3f2b8c1e-9a4d-4e2f-8b6a-1c2d3e4f5a6b";
const DAY = 24 * 60 * 60 * 1000;
const GONE = {
  ok: false,
  error: {
    code: "NOT_FOUND",
    message:
      "Can't restore: already restored, or deleted more than 7 days ago.",
  },
};
const NO_GROUP = {
  ok: false,
  error: { code: "NOT_FOUND", message: "Group not found" },
};
const UNEXPECTED = {
  ok: false,
  error: {
    code: "UNEXPECTED",
    message: "Something went wrong. Please try again.",
  },
};

describe("restoring a deleted group (temp SQLite with migrations applied)", () => {
  let testDb: TestDb;
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let clock: number;

  function at(ms: number) {
    clock = ms;
    vi.setSystemTime(new Date(ms));
  }

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at(Date.parse("2026-12-11T05:00:00.123Z"));
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    testDb = createTestDb();
  });

  afterEach(async () => {
    vi.useRealTimers();
    errorSpy.mockRestore();
    await testDb.cleanup();
  });

  function value<T>(result: { ok: true; value: T } | { ok: false }): T {
    if (!result.ok) throw new Error(`failed: ${JSON.stringify(result)}`);
    return result.value;
  }

  /**
   * A group with a row of every kind, made through the services: three
   * members, an equal, an exact (with a note) and a shares expense, a
   * payment, the log, and one deleted expense that can still be restored.
   * The clock moves between writes, so every time differs.
   */
  async function fullGroup(name: string) {
    const db = testDb.db;
    const tick = () => at(clock + 1000);
    const groupId = value(
      await createGroup(db, {
        name,
        currency: "USD",
        members: ["Aung", "မြ", "Kyaw"],
      }),
    ).id;
    const [aung, mya, kyaw] = await db.member.findMany({
      where: { groupId },
      orderBy: { createdAt: "asc" },
    });
    const base = {
      groupId,
      payerId: aung.id,
      date: "2026-12-10",
      timeZone: "Asia/Yangon",
    };
    tick();
    value(
      await addExpense(db, {
        ...base,
        amount: "10.01",
        participantIds: [aung.id, mya.id, kyaw.id],
      }),
    );
    tick();
    value(
      await addExpense(db, {
        ...base,
        amount: "9.50",
        description: "ထမင်း",
        splitMode: "exact",
        participantIds: [],
        splitMemberIds: [aung.id, mya.id],
        exactAmounts: ["2.50", "7"],
        exactNotes: ["Rice", ""],
      }),
    );
    tick();
    value(
      await addExpense(db, {
        ...base,
        amount: "30",
        description: "Taxi",
        splitMode: "shares",
        participantIds: [],
        splitMemberIds: [mya.id, kyaw.id],
        shareCounts: ["1", "2"],
      }),
    );
    tick();
    const deletedExpenseId = value(
      await addExpense(db, {
        ...base,
        amount: "4",
        description: "Tea",
        participantIds: [aung.id, mya.id],
      }),
    ).id;
    tick();
    value(await deleteExpense(db, { groupId, expenseId: deletedExpenseId }));
    tick();
    value(
      await addSettlement(db, {
        groupId,
        fromId: mya.id,
        toId: aung.id,
        amount: "1.25",
        lastPaymentId: "",
      }),
    );
    tick();
    return { groupId, deletedExpenseId };
  }

  /** Every row of one group, in every table, in a fixed order. */
  async function rowsOf(groupId: string) {
    const db = testDb.db;
    const mine = { where: { groupId }, orderBy: { id: "asc" as const } };
    return {
      group: await db.group.findMany({ where: { id: groupId } }),
      members: await db.member.findMany(mine),
      expenses: await db.expense.findMany(mine),
      participants: await db.expenseParticipant.findMany({
        where: { expense: { groupId } },
        orderBy: [{ expenseId: "asc" }, { memberId: "asc" }],
      }),
      settlements: await db.settlement.findMany(mine),
      activities: await db.activity.findMany(mine),
      deletedExpenses: await db.deletedExpense.findMany(mine),
    };
  }

  const remove = async (groupId: string) =>
    value(await deleteGroup(testDb.db, { groupId }));
  const restore = (groupId: string) => restoreGroup(testDb.db, { groupId });

  it("puts every row back as it was, with the same ids and times", async () => {
    const { groupId } = await fullGroup("ပုဂံ ခရီးစဉ်");
    const other = await fullGroup("Other");
    const before = await rowsOf(groupId);
    const otherBefore = await rowsOf(other.groupId);
    const overview = await getGroupsOverview(testDb.db, [groupId]);
    expect(value(overview)[groupId]).toBeDefined();
    // The fixture really has rows of every kind.
    expect(Object.values(before).map((rows) => rows.length > 0)).not.toContain(
      false,
    );

    await remove(groupId);
    expect(await getGroup(testDb.db, groupId)).toEqual(NO_GROUP);
    expect(Object.values(await rowsOf(groupId)).flat()).toEqual([]);

    at(clock + 2 * DAY);
    expect(await restore(groupId)).toEqual({
      ok: true,
      value: { id: groupId },
    });
    const after = await rowsOf(groupId);
    // One new row only: the restore's own log entry.
    const old = new Set(before.activities.map((row) => row.id));
    expect(after.activities.filter((row) => !old.has(row.id))).toEqual([
      {
        id: expect.any(String),
        groupId,
        kind: "group.restored",
        data: '{"name":"ပုဂံ ခရီးစဉ်"}',
        createdAt: new Date(clock),
      },
    ]);
    expect({
      ...after,
      activities: after.activities.filter((row) => old.has(row.id)),
    }).toEqual(before);
    expect(await getGroupsOverview(testDb.db, [groupId])).toEqual(overview);
    expect(await rowsOf(other.groupId)).toEqual(otherBefore);
    expect(await testDb.db.deletedGroup.count()).toBe(0);
  });

  it("logs the restore as the newest entry", async () => {
    const { groupId } = await fullGroup("Trip");
    await remove(groupId);
    at(clock + 1000);
    await restore(groupId);
    expect(
      value(await listActivity(testDb.db, groupId)).activities[0].entry,
    ).toEqual({
      kind: "group.restored",
      data: { name: "Trip" },
    });
  });

  it("can be deleted and restored again", async () => {
    const { groupId } = await fullGroup("Trip");
    for (let round = 0; round < 2; round++) {
      await remove(groupId);
      at(clock + 1000);
      expect((await restore(groupId)).ok).toBe(true);
    }
    expect((await rowsOf(groupId)).expenses).toHaveLength(3);
  });

  it("restores at most once, also when two restores run at the same time", async () => {
    const { groupId } = await fullGroup("Trip");
    await remove(groupId);
    const results = await Promise.all([restore(groupId), restore(groupId)]);
    expect(results).toContainEqual({ ok: true, value: { id: groupId } });
    expect(results).toContainEqual(GONE);
    expect(await restore(groupId)).toEqual(GONE);
    const { activities } = await rowsOf(groupId);
    expect(
      activities.filter((row) => row.kind === "group.restored"),
    ).toHaveLength(1);
  });

  it("refuses when the copy goes between the read and its delete, writing nothing", async () => {
    const { groupId } = await fullGroup("Trip");
    await remove(groupId);
    const real = testDb.db;
    const lostRace = {
      deletedGroup: real.deletedGroup,
      deletedExpense: real.deletedExpense,
      $transaction: (fn: (tx: unknown) => Promise<unknown>) =>
        real.$transaction((tx) =>
          fn(
            new Proxy(tx, {
              get: (target, key) =>
                key === "deletedGroup"
                  ? {
                      findUnique: target.deletedGroup.findUnique,
                      deleteMany: async () => ({ count: 0 }),
                    }
                  : Reflect.get(target, key),
            }),
          ),
        ),
    } as unknown as PrismaClient;
    expect(await restoreGroup(lostRace, { groupId })).toEqual(GONE);
    expect(await real.group.count()).toBe(0);
  });

  it("two deletes at the same time: one deletes and keeps one copy, the other gets NOT_FOUND", async () => {
    const { groupId } = await fullGroup("Trip");
    const both = await Promise.all([
      deleteGroup(testDb.db, { groupId }),
      deleteGroup(testDb.db, { groupId }),
    ]);
    expect(both).toContainEqual({ ok: true, value: { id: groupId } });
    expect(both).toContainEqual(NO_GROUP);
    expect(await testDb.db.deletedGroup.count()).toBe(1);
  });

  it("refuses after 7 days, the same as a group that never was", async () => {
    const { groupId } = await fullGroup("Trip");
    await remove(groupId);
    const deletedAt = clock;

    at(deletedAt + 7 * DAY - 1);
    expect(await getDeletedGroup(testDb.db, groupId)).toEqual({
      ok: true,
      value: { id: groupId, restoreUntil: new Date(deletedAt + 7 * DAY) },
    });
    at(deletedAt + 7 * DAY);
    expect(await getDeletedGroup(testDb.db, groupId)).toEqual(NO_GROUP);
    expect(await getDeletedGroup(testDb.db, MISSING_ID)).toEqual(NO_GROUP);
    expect(await restore(groupId)).toEqual(GONE);
    expect(await restore(MISSING_ID)).toEqual(GONE);
    expect(await testDb.db.group.count()).toBe(0);
  });

  it("restores until the last millisecond", async () => {
    const { groupId } = await fullGroup("Trip");
    await remove(groupId);
    at(clock + 7 * DAY - 1);
    expect((await restore(groupId)).ok).toBe(true);
  });

  it("refuses after 7 days even when removing old copies fails first", async () => {
    const { groupId } = await fullGroup("Trip");
    await remove(groupId);
    at(clock + 8 * DAY);
    vi.spyOn(testDb.db.deletedGroup, "deleteMany").mockRejectedValueOnce(
      new Error("purge boom"),
    );
    expect(await restore(groupId)).toEqual(GONE);
    expect(await testDb.db.group.count()).toBe(0);
    // Refused before the copy is touched; the next purge removes it.
    expect(await testDb.db.deletedGroup.count()).toBe(1);
  });

  it("getDeletedGroup finds only a deleted group", async () => {
    const { groupId } = await fullGroup("Trip");
    expect(await getDeletedGroup(testDb.db, groupId)).toEqual(NO_GROUP);
    await remove(groupId);
    expect((await getDeletedGroup(testDb.db, groupId)).ok).toBe(true);
    await restore(groupId);
    expect(await getDeletedGroup(testDb.db, groupId)).toEqual(NO_GROUP);
  });

  it("brings back its deleted expenses, still restorable, but not those past 7 days", async () => {
    const { groupId, deletedExpenseId } = await fullGroup("Trip");
    const old = await testDb.db.deletedExpense.findUniqueOrThrow({
      where: { id: deletedExpenseId },
    });
    const younger = "7b8c9d0e-1f2a-4b3c-9d4e-5f6a7b8c9d0e";
    await testDb.db.deletedExpense.create({
      data: { ...old, id: younger, deletedAt: new Date(clock) },
    });
    await remove(groupId);

    at(old.deletedAt.getTime() + 7 * DAY);
    expect((await restore(groupId)).ok).toBe(true);
    expect(
      value(await listDeletedExpenses(testDb.db, groupId)).map((e) => e.id),
    ).toEqual([younger]);
    // The table too: "removed for good" must not wait for the next purge.
    expect(
      await testDb.db.deletedExpense.findMany({ select: { id: true } }),
    ).toEqual([{ id: younger }]);
    expect(
      (await restoreExpense(testDb.db, { groupId, expenseId: younger })).ok,
    ).toBe(true);
  });

  it("each delete and restore removes copies past 7 days, and keeps younger ones", async () => {
    const [first, second, third] = [
      await fullGroup("First"),
      await fullGroup("Second"),
      await fullGroup("Third"),
    ];
    const copies = async () =>
      (await testDb.db.deletedGroup.findMany({ select: { id: true } })).map(
        (row) => row.id,
      );
    await remove(first.groupId);
    at(clock + 7 * DAY);
    await remove(second.groupId);
    expect(await copies()).toEqual([second.groupId]);
    at(clock + 1000);
    await remove(third.groupId);
    at(clock + 7 * DAY - 1);
    await restore(third.groupId);
    expect(await copies()).toEqual([]);
  });

  it("purgeDeletedGroups removes only copies past 7 days", async () => {
    const young = "7b8c9d0e-1f2a-4b3c-9d4e-5f6a7b8c9d0e";
    await testDb.db.deletedGroup.createMany({
      data: [
        { id: MISSING_ID, data: "{}", deletedAt: new Date(clock) },
        { id: young, data: "{}", deletedAt: new Date(clock + 1) },
      ],
    });
    await purgeDeletedGroups(testDb.db, new Date(clock + 7 * DAY));
    expect(
      await testDb.db.deletedGroup.findMany({ select: { id: true } }),
    ).toEqual([{ id: young }]);
  });

  it("a failed purge does not fail the delete, and is logged", async () => {
    const { groupId } = await fullGroup("Trip");
    vi.spyOn(testDb.db.deletedGroup, "deleteMany").mockRejectedValueOnce(
      new Error("purge boom"),
    );
    expect((await deleteGroup(testDb.db, { groupId })).ok).toBe(true);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[group] purgeDeletedGroups failed"),
      expect.any(Error),
    );
  });

  it("deletes nothing when the copy can't be written", async () => {
    const { groupId } = await fullGroup("Trip");
    const before = await rowsOf(groupId);
    // A copy already there under this id: the create breaks the primary key.
    await testDb.db.deletedGroup.create({
      data: { id: groupId, data: "{}", deletedAt: new Date(clock) },
    });
    expect(await deleteGroup(testDb.db, { groupId })).toEqual(UNEXPECTED);
    expect(await rowsOf(groupId)).toEqual(before);
  });

  it.each([["not json"], ['{"name":"Trip"}']])(
    "gives a copy that can't be read (%s) UNEXPECTED, logs it and keeps it",
    async (data) => {
      await testDb.db.deletedGroup.create({
        data: { id: MISSING_ID, data, deletedAt: new Date(clock) },
      });
      expect(await restore(MISSING_ID)).toEqual(UNEXPECTED);
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining("[group] restoreGroup failed"),
        expect.any(Error),
      );
      expect(await testDb.db.deletedGroup.count()).toBe(1);
      expect(await testDb.db.group.count()).toBe(0);
    },
  );

  it("restores a group with thousands of rows", async () => {
    const { groupId } = await fullGroup("Big");
    // One SQL statement: createMany took over 1 s for these rows, about as
    // long as the delete and restore this test is about.
    await testDb.db.$executeRaw`
      WITH RECURSIVE n(i) AS (
        SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 10000
      )
      INSERT INTO "Activity" ("id", "groupId", "kind", "data", "createdAt")
      SELECT printf('%08x-0000-4000-8000-000000000000', i), "groupId",
        'member.added', json_object('name', 'Member ' || i), "createdAt"
      FROM n, (SELECT "groupId", "createdAt" FROM "Activity"
        WHERE "groupId" = ${groupId} LIMIT 1)`;
    const before = (await rowsOf(groupId)).activities.length;
    expect(before).toBeGreaterThan(10_000);
    await remove(groupId);
    expect((await restore(groupId)).ok).toBe(true);
    expect((await rowsOf(groupId)).activities).toHaveLength(before + 1);
    // About 2 s alone, but over 5 s (Vitest's default limit) when other checks
    // share the CPU.
  }, 30_000);

  it("finds the copy from an uppercase id", async () => {
    const { groupId } = await fullGroup("Trip");
    await remove(groupId);
    expect(await restore(groupId.toUpperCase())).toEqual({
      ok: true,
      value: { id: groupId },
    });
  });

  it("rejects a malformed id with VALIDATION", async () => {
    for (const result of [
      await restoreGroup(testDb.db, { groupId: "x" }),
      await restoreGroup(testDb.db, {}),
      await getDeletedGroup(testDb.db, "x"),
    ]) {
      expect(!result.ok && result.error.code).toBe("VALIDATION");
    }
  });

  it("a failing db gives UNEXPECTED, each logged under its own name", async () => {
    const boom = () => Promise.reject(new Error("boom"));
    const fake = {
      deletedGroup: { findFirst: boom, findUnique: boom, deleteMany: boom },
      deletedExpense: { deleteMany: boom },
      $transaction: boom,
    } as unknown as PrismaClient;
    expect(await getDeletedGroup(fake, MISSING_ID)).toEqual(UNEXPECTED);
    expect(await restoreGroup(fake, { groupId: MISSING_ID })).toEqual(
      UNEXPECTED,
    );
    // Its purge fails and logs too, so the delete's own log is named.
    expect(await deleteGroup(fake, { groupId: MISSING_ID })).toEqual(
      UNEXPECTED,
    );
    for (const name of ["getDeletedGroup", "restoreGroup", "deleteGroup"]) {
      expect(errorSpy).toHaveBeenCalledWith(
        `[group] ${name} failed:`,
        expect.any(Error),
      );
    }
  });
});

// A new table or column that is not in the copy would be lost by a restore,
// with nothing else failing. Fails here first: add it to
// deletedGroupDataSchema, deleteGroup and restoreGroup, then to this list.
describe("the group copy holds every table and column", () => {
  const shape = deletedGroupDataSchema.shape;
  const expense = shape.expenses.element.shape;

  it("knows every table", () => {
    expect(Object.keys(Prisma.ModelName).sort()).toEqual([
      "Activity",
      "DeletedExpense",
      "DeletedGroup", // the copy itself
      "Expense",
      "ExpenseParticipant",
      "Group",
      "Member",
      "Session", // accounts: not part of a group
      "Settlement",
      "User",
      "UserGroup", // keeps its row while the group is deleted
    ]);
  });

  it.each([
    ["Group", Prisma.GroupScalarFieldEnum, shape, ["id"]],
    ["Member", Prisma.MemberScalarFieldEnum, shape.members.element.shape, []],
    ["Expense", Prisma.ExpenseScalarFieldEnum, expense, []],
    [
      "ExpenseParticipant",
      Prisma.ExpenseParticipantScalarFieldEnum,
      expense.participants.element.shape,
      ["expenseId"],
    ],
    [
      "Settlement",
      Prisma.SettlementScalarFieldEnum,
      shape.settlements.element.shape,
      [],
    ],
    [
      "Activity",
      Prisma.ActivityScalarFieldEnum,
      shape.activities.element.shape,
      [],
    ],
    [
      "DeletedExpense",
      Prisma.DeletedExpenseScalarFieldEnum,
      shape.deletedExpenses.element.shape,
      [],
    ],
  ])("%s", (_, columns, copied, elsewhere) => {
    const missing = Object.keys(columns).filter(
      (column) => !(column in copied) && column !== "groupId",
    );
    expect(missing).toEqual(elsewhere);
  });
});
