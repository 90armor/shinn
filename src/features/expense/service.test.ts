import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listActivity } from "@/features/activity/service";
import type { PrismaClient } from "@/generated/prisma/client";
import { AMOUNT_MAX_MINOR_UNITS } from "@/lib/limits";
import { createTestDb, type TestDb } from "@/server/testDb";
import { versionOf } from "./expenseVersion";
import {
  addExpense,
  deleteExpense,
  listExpenses,
  updateExpense,
} from "./service";

/** Valid-looking UUID v4s that are never inserted. */
const MISSING_ID = "3f2b8c1e-9a4d-4e2f-8b6a-1c2d3e4f5a6b";
const MISSING_ID_2 = "8d1e2f3a-4b5c-4d6e-9f70-a1b2c3d4e5f6";
const UNEXPECTED_MESSAGE = "Something went wrong. Please try again.";

describe("expense service (temp SQLite with migrations applied)", () => {
  let testDb: TestDb;
  let groupA: string;
  let groupB: string;
  let aung: { id: string; name: string };
  let mya: { id: string; name: string };
  let kyaw: { id: string; name: string };
  let inB: { id: string; name: string };
  let errorSpy: ReturnType<typeof vi.spyOn>;

  // Members created in one test can share a millisecond; ties then fall back
  // to the random id. Give each one a later createdAt so "member order" is
  // the creation order these tests rely on.
  let memberClock = Date.UTC(2026, 0, 1);
  async function member(groupId: string, name: string) {
    memberClock += 1000;
    return testDb.db.member.create({
      data: {
        groupId,
        name,
        nameKey: name.toLowerCase(),
        createdAt: new Date(memberClock),
      },
      select: { id: true, name: true },
    });
  }

  /** An edit from an up-to-date page: based on the expense as saved now. */
  async function save(fields: { groupId: string } & Record<string, unknown>) {
    const all = await listExpenses(testDb.db, fields.groupId);
    const saved = all.ok && all.value.find((e) => e.id === fields.expenseId);
    // None (a missing or bad id, or a stored split that can't be read): "".
    return updateExpense(testDb.db, {
      basedOn: saved ? versionOf(saved) : "",
      ...fields,
    });
  }

  async function counts() {
    return {
      expenses: await testDb.db.expense.count(),
      participants: await testDb.db.expenseParticipant.count(),
    };
  }

  beforeEach(async () => {
    // The date range is checked against the server clock: fix it at 11:30
    // on 11 Dec 2026 in Yangon. Only Date is faked; timers stay real. Rows
    // then share one createdAt: tests that need an order set it themselves.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T05:00:00Z"));
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    testDb = createTestDb();
    groupA = (
      await testDb.db.group.create({ data: { name: "A", currency: "USD" } })
    ).id;
    groupB = (
      await testDb.db.group.create({ data: { name: "B", currency: "MMK" } })
    ).id;
    aung = await member(groupA, "Aung");
    mya = await member(groupA, "Mya");
    kyaw = await member(groupA, "Kyaw");
    inB = await member(groupB, "Bo");
  });

  afterEach(async () => {
    vi.useRealTimers();
    errorSpy.mockRestore();
    await testDb.cleanup();
  });

  function input(overrides: Record<string, unknown> = {}) {
    return {
      groupId: groupA,
      payerId: aung.id,
      amount: "1,234.50",
      description: "Dinner",
      date: "2026-12-11",
      timeZone: "Asia/Yangon",
      participantIds: [aung.id, mya.id],
      ...overrides,
    };
  }

  describe("addExpense", () => {
    it("adds an expense that listExpenses reads back", async () => {
      const added = await addExpense(testDb.db, input());

      expect(added).toEqual({ ok: true, value: { id: expect.any(String) } });
      if (!added.ok) return;
      expect(await listExpenses(testDb.db, groupA)).toEqual({
        ok: true,
        value: [
          {
            id: added.value.id,
            description: "Dinner",
            date: "2026-12-11",
            amount: { amount: 123450n, currency: "USD" },
            payer: aung,
            participants: [aung, mya],
            split: { mode: "equal", participantIds: [aung.id, mya.id] },
          },
        ],
      });
    });

    it("stores the amount cap exactly as a bigint", async () => {
      await addExpense(testDb.db, input({ amount: "9,999,999,999.99" }));

      const row = await testDb.db.expense.findFirstOrThrow();
      expect(row.amount).toBe(AMOUNT_MAX_MINOR_UNITS);
    });

    it("accepts a payer who is not a participant", async () => {
      const added = await addExpense(
        testDb.db,
        input({ participantIds: [mya.id, kyaw.id] }),
      );
      expect(added.ok).toBe(true);

      const list = await listExpenses(testDb.db, groupA);
      expect(list.ok && list.value[0].payer).toEqual(aung);
      expect(list.ok && list.value[0].participants).toEqual([mya, kyaw]);
    });

    it("stores a blank description as null and Burmese text as typed", async () => {
      await addExpense(testDb.db, input({ description: "   " }));
      await addExpense(testDb.db, input({ description: " ညစာ " }));

      const rows = await testDb.db.expense.findMany({
        orderBy: { createdAt: "asc" },
      });
      expect(rows.map((row) => row.description).sort()).toEqual(
        [null, "ညစာ"].sort(),
      );
    });

    it("uses the group's currency", async () => {
      const bob = await member(groupB, "Bob");
      await addExpense(testDb.db, {
        groupId: groupB,
        payerId: inB.id,
        amount: "10",
        date: "2026-12-11",
        timeZone: "Asia/Yangon",
        participantIds: [inB.id, bob.id],
      });

      const list = await listExpenses(testDb.db, groupB);
      // Group B is MMK: whole units, so "10" is 10 kyat, not 1000 minor units.
      expect(list.ok && list.value[0].amount).toEqual({
        amount: 10n,
        currency: "MMK",
      });
    });

    // Security: ids come from the form and are untrusted.
    it("rejects a payer from another group and inserts nothing", async () => {
      const result = await addExpense(testDb.db, input({ payerId: inB.id }));

      expect(result).toEqual({
        ok: false,
        error: {
          code: "VALIDATION",
          message: "Invalid input",
          fields: { payerId: "Choose a member of this group" },
        },
      });
      expect(await counts()).toEqual({ expenses: 0, participants: 0 });
    });

    it("rejects a participant from another group and inserts nothing", async () => {
      const result = await addExpense(
        testDb.db,
        input({ participantIds: [aung.id, inB.id] }),
      );

      expect(result).toEqual({
        ok: false,
        error: {
          code: "VALIDATION",
          message: "Invalid input",
          fields: { participantIds: "Choose only members of this group" },
        },
      });
      expect(await counts()).toEqual({ expenses: 0, participants: 0 });
    });

    it("rejects ids that are not members anywhere", async () => {
      const result = await addExpense(
        testDb.db,
        input({ payerId: MISSING_ID, participantIds: [MISSING_ID_2] }),
      );

      // Full result, not only the fields: must match the other-group cases
      // above exactly (no existence leak).
      expect(result).toEqual({
        ok: false,
        error: {
          code: "VALIDATION",
          message: "Invalid input",
          fields: {
            payerId: "Choose a member of this group",
            participantIds: "Choose only members of this group",
          },
        },
      });
      expect(await counts()).toEqual({ expenses: 0, participants: 0 });
    });

    it("rejects a group with no members", async () => {
      const empty = (
        await testDb.db.group.create({ data: { name: "E", currency: "USD" } })
      ).id;

      const result = await addExpense(testDb.db, input({ groupId: empty }));

      expect(result.ok).toBe(false);
      expect(!result.ok && result.error.code).toBe("VALIDATION");
      expect(await counts()).toEqual({ expenses: 0, participants: 0 });
    });

    it("returns NOT_FOUND for an unknown group", async () => {
      expect(
        await addExpense(testDb.db, input({ groupId: MISSING_ID })),
      ).toEqual({
        ok: false,
        error: { code: "NOT_FOUND", message: "Group not found" },
      });
    });

    it("returns VALIDATION for a malformed group id", async () => {
      const result = await addExpense(testDb.db, input({ groupId: "nope" }));
      expect(!result.ok && result.error.fields).toEqual({
        groupId: "Invalid ID",
      });
    });

    it("rejects an impossible date and inserts nothing", async () => {
      const result = await addExpense(testDb.db, input({ date: "2026-02-30" }));

      expect(result).toEqual({
        ok: false,
        error: {
          code: "VALIDATION",
          message: "Invalid input",
          fields: { date: "Choose a date" },
        },
      });
      expect(await counts()).toEqual({ expenses: 0, participants: 0 });
    });

    it("checks the date range against the server clock when it runs", async () => {
      const tomorrow = input({ date: "2026-12-12" });
      expect(await addExpense(testDb.db, tomorrow)).toEqual({
        ok: false,
        error: {
          code: "VALIDATION",
          message: "Invalid input",
          fields: { date: "Choose a date from 11 Dec 2025 to today" },
        },
      });
      expect(await counts()).toEqual({ expenses: 0, participants: 0 });

      // 00:30 on 12 Dec in Yangon: the same date is today now.
      vi.setSystemTime(new Date("2026-12-11T18:00:00Z"));
      expect((await addExpense(testDb.db, tomorrow)).ok).toBe(true);
    });

    // A zone the server does not know never blocks a save: the date is
    // checked against the range that covers every zone (UTC day ± 1 day).
    it("saves with an unknown time zone, checking the widest range", async () => {
      const unknown = (date: string) =>
        addExpense(testDb.db, input({ timeZone: "Etc/Unknown", date }));
      // 12 Dec is tomorrow in UTC, but already today in UTC+14.
      expect((await unknown("2026-12-12")).ok).toBe(true);
      expect(await unknown("2026-12-13")).toMatchObject({
        ok: false,
        error: { fields: { date: "Choose a date from 10 Dec 2025 to today" } },
      });
      expect(await counts()).toEqual({ expenses: 1, participants: 2 });
    });

    it("returns every field error at once and inserts nothing", async () => {
      const result = await addExpense(
        testDb.db,
        input({ payerId: "", amount: "0", participantIds: [] }),
      );

      expect(
        !result.ok && Object.keys(result.error.fields ?? {}).sort(),
      ).toEqual(["amount", "participantIds", "payerId"]);
      expect(await counts()).toEqual({ expenses: 0, participants: 0 });
    });

    // All or nothing: the expense row is written, then the participant insert
    // fails; the interactive transaction must roll the expense back.
    it("rolls back the expense when the participant insert fails", async () => {
      const createdIds: string[] = [];
      const failing = testDb.db.$extends({
        query: {
          expense: {
            async create({ args, query }) {
              const row = await query(args);
              createdIds.push((row as { id: string }).id);
              return row;
            },
          },
          expenseParticipant: {
            createMany() {
              throw new Error("boom: participant insert failed");
            },
          },
        },
      }) as unknown as PrismaClient;

      const result = await addExpense(failing, input());

      expect(result).toEqual({
        ok: false,
        error: { code: "UNEXPECTED", message: UNEXPECTED_MESSAGE },
      });
      expect(createdIds).toHaveLength(1);
      expect(await counts()).toEqual({ expenses: 0, participants: 0 });
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining("[expense]"),
        expect.any(Error),
      );
    });
  });

  // The form sends an id with each new expense and keeps it for a retry, so a
  // request whose answer got lost is not saved twice.
  describe("addExpense sent again with the same id", () => {
    const ID = "5a9d3c7e-1b2f-4c8d-9e6a-7f0b1c2d3e4f";
    const ALREADY_SAVED = {
      ok: false,
      error: {
        code: "CONFLICT",
        message:
          "Your earlier try was saved. To change it, edit it in Expenses. To add another one, press Add expense again.",
      },
    };
    const kinds = async () => {
      const activity = await listActivity(testDb.db, groupA);
      if (!activity.ok) throw new Error("expected ok");
      return activity.value.activities.map(({ entry }) => entry?.kind);
    };
    const add = (overrides: Record<string, unknown> = {}) =>
      addExpense(testDb.db, input({ expenseId: ID, ...overrides }));

    it("saves the expense once, with one log entry", async () => {
      const first = await add();
      expect(first).toEqual({ ok: true, value: { id: expect.any(String) } });
      expect(await add()).toEqual(first);

      expect(await counts()).toEqual({ expenses: 1, participants: 2 });
      expect(await kinds()).toEqual(["expense.added"]);
    });

    it("knows the id in capitals and the people in another order", async () => {
      const first = await add();
      expect(
        await add({
          expenseId: ID.toUpperCase(),
          participantIds: [mya.id, aung.id],
        }),
      ).toEqual(first);
      expect(await counts()).toEqual({ expenses: 1, participants: 2 });
    });

    it.each(["exact", "shares"])("knows a split by %s", async (splitMode) => {
      const split = {
        splitMode,
        amount: "30",
        splitMemberIds: [aung.id, mya.id, kyaw.id],
        exactAmounts: ["10", "20", ""],
        exactNotes: ["tea", "", ""],
        shareCounts: ["1", "2", ""],
      };
      const first = await add(split);
      expect(first.ok).toBe(true);
      expect(await add(split)).toEqual(first);
      expect(await counts()).toEqual({ expenses: 1, participants: 2 });
    });

    it("saves it once when both arrive at the same moment", async () => {
      const [first, second] = await Promise.all([add(), add()]);
      expect(first.ok).toBe(true);
      expect(second).toEqual(first);
      expect(await counts()).toEqual({ expenses: 1, participants: 2 });
      expect(await kinds()).toEqual(["expense.added"]);
    });

    it.each([
      ["amount", { amount: "99" }],
      ["description", { description: "Lunch" }],
      ["date", { date: "2026-12-10" }],
      ["payer", () => ({ payerId: mya.id })],
      ["people", () => ({ participantIds: [aung.id] })],
    ])(
      "says so when the %s was changed before the retry",
      async (_, change) => {
        await add();
        expect(
          await add(typeof change === "function" ? change() : change),
        ).toEqual(ALREADY_SAVED);

        const list = await listExpenses(testDb.db, groupA);
        expect(list.ok && list.value).toMatchObject([
          {
            amount: { amount: 123450n },
            description: "Dinner",
            date: "2026-12-11",
            payer: aung,
            participants: [aung, mya],
          },
        ]);
        expect(await kinds()).toEqual(["expense.added"]);
      },
    );

    it("does not bring back an expense that was deleted before the retry", async () => {
      const first = await add();
      if (!first.ok) throw new Error("expected ok");
      const deleted = await deleteExpense(testDb.db, {
        groupId: groupA,
        expenseId: first.value.id,
      });
      expect(deleted.ok).toBe(true);
      expect(await add()).toEqual(ALREADY_SAVED);
      expect(await counts()).toEqual({ expenses: 0, participants: 0 });
    });

    it("does not touch or meet another group's expense sent with the same id", async () => {
      const theirs = {
        groupId: groupB,
        payerId: inB.id,
        participantIds: [inB.id],
        amount: "500",
      };
      const [inGroupB, inGroupA] = [await add(theirs), await add()];
      expect(inGroupB.ok && inGroupA.ok).toBe(true);
      expect(inGroupA).not.toEqual(inGroupB);
      // Nor does it take the id of an expense that is there.
      const taken = inGroupB.ok ? inGroupB.value.id : "";
      expect(await add({ expenseId: taken })).not.toEqual(inGroupB);
      expect(await counts()).toEqual({ expenses: 3, participants: 5 });
    });

    it("logs an earlier try whose stored split can't be read", async () => {
      await add();
      await testDb.db.expense.updateMany({ data: { splitMode: "odd" } });
      expect(await add()).toEqual({
        ok: false,
        error: { code: "UNEXPECTED", message: UNEXPECTED_MESSAGE },
      });
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining("stored split does not fit its mode"),
        expect.any(Error),
      );
    });

    it("adds two equal expenses that have an id each", async () => {
      await add();
      expect((await add({ expenseId: MISSING_ID })).ok).toBe(true);
      expect(await counts()).toEqual({ expenses: 2, participants: 4 });
    });

    it.each([undefined, ""])(
      "still adds an expense sent without an id (%j)",
      async (expenseId) => {
        expect((await add({ expenseId })).ok).toBe(true);
        expect((await add({ expenseId })).ok).toBe(true);
        expect(await counts()).toEqual({ expenses: 2, participants: 4 });
      },
    );

    it("refuses an id that is not a UUID v4", async () => {
      expect(await add({ expenseId: "1" })).toEqual({
        ok: false,
        error: {
          code: "VALIDATION",
          message: "Invalid input",
          fields: { expenseId: "Invalid ID" },
        },
      });
      expect(await counts()).toEqual({ expenses: 0, participants: 0 });
    });
  });

  describe("listExpenses", () => {
    it("lists newest first and only this group's expenses", async () => {
      const first = await addExpense(testDb.db, input({ description: "1st" }));
      const second = await addExpense(testDb.db, input({ description: "2nd" }));
      await addExpense(testDb.db, {
        groupId: groupB,
        payerId: inB.id,
        amount: "5",
        date: "2026-12-11",
        timeZone: "Asia/Yangon",
        participantIds: [inB.id],
      });
      if (!first.ok || !second.ok) throw new Error("setup failed");
      // Same-millisecond inserts would tie; set the times explicitly.
      await testDb.db.expense.update({
        where: { id: first.value.id },
        data: { createdAt: new Date("2026-01-01T00:00:00Z") },
      });
      await testDb.db.expense.update({
        where: { id: second.value.id },
        data: { createdAt: new Date("2026-01-02T00:00:00Z") },
      });

      const list = await listExpenses(testDb.db, groupA);
      expect(list.ok && list.value.map((e) => e.description)).toEqual([
        "2nd",
        "1st",
      ]);
    });

    it("lists by date, newest first; the same date, the last added first", async () => {
      const ids = {
        oldest: await added({ description: "Dec 1", date: "2026-12-01" }),
        sameDayFirst: await added({
          description: "Dec 10 a",
          date: "2026-12-10",
        }),
        sameDayLater: await added({
          description: "Dec 10 b",
          date: "2026-12-10",
        }),
        // Added last, but happened before the others: sorts by its date.
        addedLate: await added({ description: "Nov 30", date: "2026-11-30" }),
      };
      // Same-millisecond inserts would tie; set the times in add order.
      const order = [
        ids.oldest,
        ids.sameDayFirst,
        ids.sameDayLater,
        ids.addedLate,
      ];
      for (const [index, id] of order.entries()) {
        await testDb.db.expense.update({
          where: { id },
          data: { createdAt: new Date(Date.UTC(2026, 11, 1, 0, index)) },
        });
      }

      expect((await list()).map((e) => e.description)).toEqual([
        "Dec 10 b",
        "Dec 10 a",
        "Dec 1",
        "Nov 30",
      ]);
    });

    it("lists participants in member order", async () => {
      await addExpense(
        testDb.db,
        input({ participantIds: [kyaw.id, aung.id, mya.id] }),
      );

      const list = await listExpenses(testDb.db, groupA);
      expect(list.ok && list.value[0].participants).toEqual([aung, mya, kyaw]);
    });

    it("returns an empty list for a group with no expenses", async () => {
      expect(await listExpenses(testDb.db, groupA)).toEqual({
        ok: true,
        value: [],
      });
    });

    it("returns VALIDATION for a malformed id", async () => {
      const result = await listExpenses(testDb.db, "nope");
      expect(!result.ok && result.error.code).toBe("VALIDATION");
    });

    it("returns UNEXPECTED when the stored currency is not supported", async () => {
      await addExpense(testDb.db, input());
      await testDb.db.group.update({
        where: { id: groupA },
        data: { currency: "XXX" },
      });

      expect(await listExpenses(testDb.db, groupA)).toEqual({
        ok: false,
        error: { code: "UNEXPECTED", message: UNEXPECTED_MESSAGE },
      });
      expect(errorSpy).toHaveBeenCalled();
    });
  });

  /** Adds the default expense (or with overrides) and returns its id. */
  async function added(overrides: Record<string, unknown> = {}) {
    const result = await addExpense(testDb.db, input(overrides));
    if (!result.ok) throw new Error(`expected ok, got ${result.error.code}`);
    return result.value.id;
  }

  async function list(groupId = groupA) {
    const result = await listExpenses(testDb.db, groupId);
    if (!result.ok) throw new Error(`expected ok, got ${result.error.code}`);
    return result.value;
  }

  const EXPENSE_NOT_FOUND = {
    ok: false,
    error: { code: "NOT_FOUND", message: "Expense not found" },
  };

  describe("updateExpense", () => {
    function edit(expenseId: string, overrides: Record<string, unknown> = {}) {
      return save({
        ...input(),
        expenseId,
        amount: "5,000",
        description: "Taxi",
        date: "2026-12-05",
        payerId: mya.id,
        participantIds: [mya.id, kyaw.id],
        ...overrides,
      });
    }

    it("changes amount, description, date, payer and participants", async () => {
      const id = await added();

      expect(await edit(id)).toEqual({ ok: true, value: { id } });
      expect(await list()).toEqual([
        {
          id,
          description: "Taxi",
          date: "2026-12-05",
          amount: { amount: 500000n, currency: "USD" },
          payer: mya,
          participants: [mya, kyaw],
          split: { mode: "equal", participantIds: [mya.id, kyaw.id] },
        },
      ]);
      expect(await counts()).toEqual({ expenses: 1, participants: 2 });
    });

    it("stores a blank description as null", async () => {
      const id = await added();
      await edit(id, { description: "   " });
      expect((await list())[0]?.description).toBeNull();
    });

    it("leaves other expenses alone", async () => {
      const first = await added();
      const second = await added({ description: "Lunch" });
      await edit(first);

      const byId = new Map((await list()).map((e) => [e.id, e]));
      expect(byId.get(second)).toEqual({
        id: second,
        description: "Lunch",
        date: "2026-12-11",
        amount: { amount: 123450n, currency: "USD" },
        payer: aung,
        participants: [aung, mya],
        split: { mode: "equal", participantIds: [aung.id, mya.id] },
      });
    });

    it("rejects invalid input and changes nothing", async () => {
      const id = await added();
      const before = await list();

      const result = await edit(id, { amount: "0" });
      expect(result).toEqual({
        ok: false,
        error: {
          code: "VALIDATION",
          message: "Invalid input",
          fields: { amount: "Amount must be more than 0" },
        },
      });
      expect(await list()).toEqual(before);
    });

    it("rejects a payer or participant from another group and changes nothing", async () => {
      const id = await added();
      const before = await list();

      expect(
        await edit(id, { payerId: inB.id, participantIds: [inB.id] }),
      ).toEqual({
        ok: false,
        error: {
          code: "VALIDATION",
          message: "Invalid input",
          fields: {
            payerId: "Choose a member of this group",
            participantIds: "Choose only members of this group",
          },
        },
      });
      expect(await list()).toEqual(before);
    });

    // Security: no existence leak. Group A + an expense of group B must look
    // exactly like an expense id that exists nowhere, and B's row is kept.
    it("gives an expense of another group the same NOT_FOUND as a missing one", async () => {
      const bob = await member(groupB, "Bob");
      const inGroupB = await added({
        groupId: groupB,
        payerId: inB.id,
        participantIds: [inB.id, bob.id],
        amount: "10",
      });
      const listB = await list(groupB);

      const otherGroup = await edit(inGroupB);
      const missing = await edit(MISSING_ID);

      expect(otherGroup).toEqual(missing);
      expect(otherGroup).toEqual(EXPENSE_NOT_FOUND);
      expect(await list(groupB)).toEqual(listB);
    });

    // An expense saved more than a year ago (or before the range existed)
    // can still be edited without moving its date into the range.
    it("keeps an out-of-range saved date unchanged, but never moves a date out of range", async () => {
      const id = await added();
      await testDb.db.expense.update({
        where: { id },
        data: { date: "2020-01-01" },
      });

      expect(await edit(id, { date: "2020-01-01" })).toEqual({
        ok: true,
        value: { id },
      });
      expect((await list())[0]?.amount.amount).toBe(500000n);

      const moved = await edit(id, { date: "2020-01-02", amount: "1" });
      expect(!moved.ok && moved.error.fields).toEqual({
        date: "Choose a date from 11 Dec 2025 to today",
      });
      expect((await list())[0]).toMatchObject({
        date: "2020-01-01",
        amount: { amount: 500000n },
      });
    });

    // The saved date is read before the fields are checked, so a missing
    // expense is NOT_FOUND even when the fields are invalid too.
    it("returns NOT_FOUND for a missing expense before checking its fields", async () => {
      expect(await edit(MISSING_ID, { amount: "0" })).toEqual(
        EXPENSE_NOT_FOUND,
      );
    });

    it("returns NOT_FOUND for a missing group", async () => {
      const id = await added();
      const result = await edit(id, { groupId: MISSING_ID });
      expect(!result.ok && result.error.code).toBe("NOT_FOUND");
    });

    it.each([["not-a-uuid"], [""], [undefined]])(
      "rejects malformed expense id %j with VALIDATION",
      async (expenseId) => {
        const result = await edit(expenseId as string);
        expect(!result.ok && result.error.code).toBe("VALIDATION");
      },
    );
  });

  // Two people edit one expense: the second save must not silently undo the
  // first (docs/decisions/expenses.md › Edit of an expense changed meanwhile).
  describe("updateExpense on an expense changed since it was opened", () => {
    const CHANGED = {
      ok: false,
      error: {
        code: "CONFLICT",
        message: "This expense was changed since you opened it",
      },
    };
    const exactInput = (rows: string[], notes = ["", "", ""]) =>
      input({
        splitMode: "exact",
        splitMemberIds: [aung.id, mya.id, kyaw.id],
        exactAmounts: rows,
        exactNotes: notes,
      });
    const sharesInput = (rows: string[]) =>
      input({
        splitMode: "shares",
        splitMemberIds: [aung.id, mya.id, kyaw.id],
        shareCounts: rows,
      });

    it("refuses an edit based on an older version, and changes nothing", async () => {
      const id = await added();
      const basedOn = versionOf((await list())[0]);
      await save({ ...input({ amount: "45" }), expenseId: id });
      const before = await list();
      const entries = await testDb.db.activity.count();

      const result = await updateExpense(testDb.db, {
        ...input({ description: "Dinner with Thida" }),
        expenseId: id,
        basedOn,
      });

      expect(result).toEqual(CHANGED);
      expect(await list()).toEqual(before);
      expect(await testDb.db.activity.count()).toBe(entries);
    });

    it.each<[string, () => object, () => object]>([
      ["payer", () => input(), () => input({ payerId: mya.id })],
      ["amount", () => input(), () => input({ amount: "1" })],
      ["description", () => input(), () => input({ description: "" })],
      ["date", () => input(), () => input({ date: "2026-12-10" })],
      ["people", () => input(), () => input({ participantIds: [kyaw.id] })],
      ["split mode", () => input(), () => sharesInput(["1", "1", ""])],
      [
        "exact value",
        () => exactInput(["1,000", "234.50", ""]),
        () => exactInput(["1,000.50", "234", ""]),
      ],
      [
        "exact note",
        () => exactInput(["1,000", "234.50", ""]),
        () => exactInput(["1,000", "234.50", ""], ["Tea", "", ""]),
      ],
      [
        "share count",
        () => sharesInput(["1", "1", ""]),
        () => sharesInput(["2", "1", ""]),
      ],
    ])("notices a changed %s", async (_, first, theirs) => {
      const id = await added({ ...first() });
      const basedOn = versionOf((await list())[0]);
      expect(await save({ ...input(), ...theirs(), expenseId: id })).toEqual({
        ok: true,
        value: { id },
      });
      const before = await list();

      const result = await updateExpense(testDb.db, {
        ...input({ amount: "77" }),
        expenseId: id,
        basedOn,
      });

      expect(result).toEqual(CHANGED);
      expect(await list()).toEqual(before);
    });

    it.each([[undefined], [""], [7]])(
      "refuses an edit that sends %j as its version",
      async (basedOn) => {
        const id = await added();
        expect(
          await updateExpense(testDb.db, {
            ...input({ amount: "45" }),
            expenseId: id,
            basedOn,
          }),
        ).toEqual(CHANGED);
      },
    );

    // The first try was saved and only its answer got lost.
    it("accepts the same edit sent again, and logs it once", async () => {
      const id = await added();
      const edit = {
        ...input({ amount: "45" }),
        expenseId: id,
        basedOn: versionOf((await list())[0]),
      };
      expect(await updateExpense(testDb.db, edit)).toMatchObject({ ok: true });
      const entries = await testDb.db.activity.count();
      expect(await updateExpense(testDb.db, edit)).toEqual({
        ok: true,
        value: { id },
      });
      expect(await testDb.db.activity.count()).toBe(entries);
    });

    it("accepts the edit once it is based on the newest version", async () => {
      const id = await added();
      await save({ ...input({ amount: "45" }), expenseId: id });
      expect(
        await updateExpense(testDb.db, {
          ...input({ amount: "45", description: "Dinner with Thida" }),
          expenseId: id,
          basedOn: versionOf((await list())[0]),
        }),
      ).toMatchObject({ ok: true });
      expect((await list())[0]).toMatchObject({
        description: "Dinner with Thida",
        amount: { amount: 4500n },
      });
    });

    it("saves one of two different edits sent at once", async () => {
      const id = await added();
      const basedOn = versionOf((await list())[0]);
      const results = await Promise.all(
        ["45", "46"].map((amount) =>
          updateExpense(testDb.db, {
            ...input({ amount }),
            expenseId: id,
            basedOn,
          }),
        ),
      );
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(results).toContainEqual(CHANGED);
    });

    // The old form still holds what a friend took away: that is not the
    // user's mistake, so it must not read as a field error.
    it.each<[string, () => object]>([
      ["payer", () => ({ payerId: kyaw.id })],
      ["participant", () => ({ participantIds: [aung.id, kyaw.id] })],
    ])(
      "says changed, not a field error, when the old %s was removed from the group",
      async (_, first) => {
        const old = input(first() as Record<string, unknown>);
        const id = await added(old);
        const basedOn = versionOf((await list())[0]);
        await save({ ...input(), expenseId: id });
        await testDb.db.member.delete({ where: { id: kyaw.id } });

        expect(
          await updateExpense(testDb.db, { ...old, expenseId: id, basedOn }),
        ).toEqual(CHANGED);
      },
    );

    it("says changed, not a field error, when a friend moved an old date into range", async () => {
      const id = await added();
      await testDb.db.expense.update({
        where: { id },
        data: { date: "2020-01-01" },
      });
      const basedOn = versionOf((await list())[0]);
      await save({ ...input(), expenseId: id });

      expect(
        await updateExpense(testDb.db, {
          ...input({ date: "2020-01-01" }),
          expenseId: id,
          basedOn,
        }),
      ).toEqual(CHANGED);
    });

    it("gives another group's expense the same NOT_FOUND as a missing one", async () => {
      const id = await added();
      const other = await updateExpense(testDb.db, {
        ...input({ groupId: groupB }),
        expenseId: id,
        basedOn: "old",
      });
      const missing = await updateExpense(testDb.db, {
        ...input(),
        expenseId: MISSING_ID,
        basedOn: "old",
      });
      expect(other).toEqual(EXPENSE_NOT_FOUND);
      expect(missing).toEqual(other);
    });
  });

  describe("deleteExpense", () => {
    it("deletes the expense and its participants", async () => {
      const id = await added();
      const kept = await added({ description: "Lunch" });

      expect(
        await deleteExpense(testDb.db, { groupId: groupA, expenseId: id }),
      ).toEqual({ ok: true, value: { id } });
      expect((await list()).map((e) => e.id)).toEqual([kept]);
      expect(await counts()).toEqual({ expenses: 1, participants: 2 });
    });

    it("gives an expense of another group the same NOT_FOUND as a missing one", async () => {
      const bob = await member(groupB, "Bob");
      const inGroupB = await added({
        groupId: groupB,
        payerId: inB.id,
        participantIds: [inB.id, bob.id],
        amount: "10",
      });

      const otherGroup = await deleteExpense(testDb.db, {
        groupId: groupA,
        expenseId: inGroupB,
      });
      const missing = await deleteExpense(testDb.db, {
        groupId: groupA,
        expenseId: MISSING_ID,
      });

      expect(otherGroup).toEqual(missing);
      expect(otherGroup).toEqual(EXPENSE_NOT_FOUND);
      expect((await list(groupB)).map((e) => e.id)).toEqual([inGroupB]);
    });

    it.each([
      [{ groupId: "x", expenseId: MISSING_ID }],
      [{ expenseId: MISSING_ID }],
      [{ groupId: MISSING_ID, expenseId: "x" }],
    ])("rejects malformed input %j with VALIDATION", async (bad) => {
      const id = await added();
      const result = await deleteExpense(testDb.db, bad);
      expect(!result.ok && result.error.code).toBe("VALIDATION");
      expect((await list()).map((e) => e.id)).toEqual([id]);
    });
  });

  // Exact amounts and shares. The form sends one hidden member id per member
  // (splitMemberIds) and one value per member; blank means not sharing.
  describe("split", () => {
    /** Group A's members in member order, with one value each. */
    function splitInput(
      mode: "exact" | "shares",
      values: readonly string[],
      overrides: Record<string, unknown> = {},
    ) {
      return input({
        splitMode: mode,
        participantIds: [],
        splitMemberIds: [aung.id, mya.id, kyaw.id],
        [mode === "exact" ? "exactAmounts" : "shareCounts"]: values,
        ...overrides,
      });
    }

    async function storedRows() {
      return testDb.db.expenseParticipant.findMany({
        orderBy: { member: { createdAt: "asc" } },
        select: { memberId: true, value: true },
      });
    }

    it("adds an exact split: listExpenses reads back the mode and each amount", async () => {
      const id = await added(splitInput("exact", ["1,000.00", "234.50", ""]));

      expect(await list()).toEqual([
        {
          id,
          description: "Dinner",
          date: "2026-12-11",
          amount: { amount: 123450n, currency: "USD" },
          payer: aung,
          participants: [aung, mya],
          split: {
            mode: "exact",
            parts: [
              { participantId: aung.id, value: 100000n, note: null },
              { participantId: mya.id, value: 23450n, note: null },
            ],
          },
        },
      ]);
      expect(await testDb.db.expense.findFirstOrThrow()).toMatchObject({
        splitMode: "exact",
      });
      expect(await storedRows()).toEqual([
        { memberId: aung.id, value: 100000n },
        { memberId: mya.id, value: 23450n },
      ]);
    });

    it("adds an exact split with notes: stored trimmed, read back, blank as null", async () => {
      await added(
        splitInput("exact", ["1,000.00", "234.50", ""], {
          exactNotes: [" Latte ", "", ""],
        }),
      );

      expect((await list())[0]?.split).toEqual({
        mode: "exact",
        parts: [
          { participantId: aung.id, value: 100000n, note: "Latte" },
          { participantId: mya.id, value: 23450n, note: null },
        ],
      });
      expect(
        await testDb.db.expenseParticipant.findMany({
          orderBy: { member: { createdAt: "asc" } },
          select: { note: true },
        }),
      ).toEqual([{ note: "Latte" }, { note: null }]);
    });

    it("an edit that changes only a note saves it and logs one entry", async () => {
      const id = await added(splitInput("exact", ["1,000.00", "234.50", ""]));
      const before = await testDb.db.activity.count();

      const result = await save({
        ...splitInput("exact", ["1,000.00", "234.50", ""], {
          exactNotes: ["", "Tea", ""],
        }),
        expenseId: id,
      });

      expect(result).toEqual({ ok: true, value: { id } });
      expect((await list())[0]?.split).toEqual({
        mode: "exact",
        parts: [
          { participantId: aung.id, value: 100000n, note: null },
          { participantId: mya.id, value: 23450n, note: "Tea" },
        ],
      });
      expect(await testDb.db.activity.count()).toBe(before + 1);
    });

    it("re-saving the same notes, typed differently, writes nothing", async () => {
      const notes = { exactNotes: ["Latte", "", ""] };
      const id = await added(
        splitInput("exact", ["1,000.00", "234.50", ""], notes),
      );
      const before = await testDb.db.activity.count();

      await save({
        ...splitInput("exact", ["1,000.00", "234.50", ""], {
          exactNotes: [" Latte ", " ", ""],
        }),
        expenseId: id,
      });

      expect(await testDb.db.activity.count()).toBe(before);
    });

    it("an edit from exact to shares drops the notes", async () => {
      const id = await added(
        splitInput("exact", ["1,000.00", "234.50", ""], {
          exactNotes: ["Latte", "Tea", ""],
        }),
      );

      await save({
        ...splitInput("shares", ["1", "1", ""], {
          exactNotes: ["Latte", "Tea", ""],
        }),
        expenseId: id,
      });

      expect(
        await testDb.db.expenseParticipant.findMany({ select: { note: true } }),
      ).toEqual([{ note: null }, { note: null }]);
      expect((await list())[0]?.split.mode).toBe("shares");
    });

    it("adds a shares split", async () => {
      await added(splitInput("shares", ["2", "", "1"]));

      expect((await list())[0]?.split).toEqual({
        mode: "shares",
        parts: [
          { participantId: aung.id, value: 2n },
          { participantId: kyaw.id, value: 1n },
        ],
      });
      expect((await list())[0]?.participants).toEqual([aung, kyaw]);
    });

    it("an equal expense stores splitMode equal and no values", async () => {
      await added();

      expect(await testDb.db.expense.findFirstOrThrow()).toMatchObject({
        splitMode: "equal",
      });
      expect(await storedRows()).toEqual([
        { memberId: aung.id, value: null },
        { memberId: mya.id, value: null },
      ]);
    });

    // Security: the hidden member ids are untrusted. Another group's member
    // must look exactly like an id that exists nowhere.
    it("rejects another group's member in splitMemberIds like a missing id, and inserts nothing", async () => {
      const otherGroup = await addExpense(
        testDb.db,
        splitInput("exact", ["1,000.00", "", "234.50"], {
          splitMemberIds: [aung.id, mya.id, inB.id],
        }),
      );
      const missing = await addExpense(
        testDb.db,
        splitInput("exact", ["1,000.00", "", "234.50"], {
          splitMemberIds: [aung.id, mya.id, MISSING_ID],
        }),
      );

      expect(otherGroup).toEqual({
        ok: false,
        error: {
          code: "VALIDATION",
          message: "Invalid input",
          fields: { splitMemberIds: "Choose only members of this group" },
        },
      });
      expect(missing).toEqual(otherGroup);
      expect(await counts()).toEqual({ expenses: 0, participants: 0 });
    });

    it("checks only the people sharing: a blank row's member id is never looked up", async () => {
      // MISSING_ID is not sharing (blank), so it does not block the save.
      const id = await added(
        splitInput("shares", ["1", "1", ""], {
          splitMemberIds: [aung.id, mya.id, MISSING_ID],
        }),
      );
      expect((await list())[0]?.id).toBe(id);
    });

    it("an edit from equal to exact replaces the participants and their values", async () => {
      const id = await added();

      const result = await save({
        ...splitInput("exact", ["", "1,000.00", "234.50"]),
        expenseId: id,
      });

      expect(result).toEqual({ ok: true, value: { id } });
      expect((await list())[0]).toMatchObject({
        participants: [mya, kyaw],
        split: {
          mode: "exact",
          parts: [
            { participantId: mya.id, value: 100000n, note: null },
            { participantId: kyaw.id, value: 23450n, note: null },
          ],
        },
      });
      expect(await storedRows()).toEqual([
        { memberId: mya.id, value: 100000n },
        { memberId: kyaw.id, value: 23450n },
      ]);
    });

    it("an edit that changes only the values saves them and logs one entry", async () => {
      const id = await added(splitInput("shares", ["2", "1", ""]));
      const before = await testDb.db.activity.count();

      await save({
        ...splitInput("shares", ["1", "2", ""]),
        expenseId: id,
      });

      expect((await list())[0]?.split).toEqual({
        mode: "shares",
        parts: [
          { participantId: aung.id, value: 1n },
          { participantId: mya.id, value: 2n },
        ],
      });
      expect(await testDb.db.activity.count()).toBe(before + 1);
    });

    it("an edit that changes only the mode (same people) saves it", async () => {
      const id = await added();

      await save({
        ...splitInput("shares", ["1", "1", ""]),
        expenseId: id,
      });

      expect((await list())[0]?.split).toEqual({
        mode: "shares",
        parts: [
          { participantId: aung.id, value: 1n },
          { participantId: mya.id, value: 1n },
        ],
      });
    });

    it.each([
      [
        "equal",
        () => input(),
        () => input({ participantIds: [aung.id, mya.id, kyaw.id] }),
      ],
      [
        "shares",
        () => splitInput("shares", ["2", "1", ""]),
        () => splitInput("shares", ["2", "1", "1"]),
      ],
    ])(
      "an edit that only adds a person (%s) saves it and logs one entry",
      async (_, before, after) => {
        const id = await added(before());
        const entries = await testDb.db.activity.count();

        const result = await save({
          ...after(),
          expenseId: id,
        });

        expect(result).toEqual({ ok: true, value: { id } });
        expect((await list())[0]?.participants.map((p) => p.id)).toEqual([
          aung.id,
          mya.id,
          kyaw.id,
        ]);
        expect(await testDb.db.activity.count()).toBe(entries + 1);
      },
    );

    it("re-saving the same split, typed differently, writes nothing", async () => {
      const id = await added(splitInput("exact", ["1,000.00", "234.50", ""]));
      const before = await testDb.db.activity.count();

      const result = await save({
        ...splitInput("exact", ["1000", " 234.5 ", "0"]),
        expenseId: id,
      });

      expect(result).toEqual({ ok: true, value: { id } });
      expect(await testDb.db.activity.count()).toBe(before);
    });

    it("re-saving the same fields over a stored split that does not fit its mode rewrites it", async () => {
      const id = await added();
      await testDb.db.expenseParticipant.updateMany({
        where: { expenseId: id },
        data: { value: 5n },
      });
      expect((await listExpenses(testDb.db, groupA)).ok).toBe(false);
      const before = await testDb.db.activity.count();

      const result = await save({
        ...input(),
        expenseId: id,
      });

      expect(result).toEqual({ ok: true, value: { id } });
      const rows = await testDb.db.expenseParticipant.findMany({
        where: { expenseId: id },
      });
      expect(rows.map((row) => row.value)).toEqual([null, null]);
      expect((await list())[0]?.split.mode).toBe("equal");
      expect(await testDb.db.activity.count()).toBe(before + 1);
    });

    it("records which amounts and notes of an exact split changed, never a note's text", async () => {
      const id = await added(
        splitInput("exact", ["1,000", "234.50", ""], {
          exactNotes: ["Latte", "", ""],
        }),
      );
      await save({
        ...splitInput("exact", ["1,000", "200", "34.50"], {
          exactNotes: ["Mocha", "", ""],
        }),
        expenseId: id,
      });

      const row = await testDb.db.activity.findFirstOrThrow({
        where: { groupId: groupA, kind: "expense.updated" },
      });
      expect(JSON.parse(row.data).changes).toEqual({
        split: {
          from: { mode: "exact", count: 2 },
          to: { mode: "exact", count: 3 },
          added: { names: ["Kyaw"], more: 0 },
          removed: { names: [], more: 0 },
          parts: {
            changes: [
              { name: "Aung", note: "changed" },
              { name: "Mya", from: "23450", to: "20000" },
            ],
            more: 0,
          },
        },
      });
      expect(row.data).not.toMatch(/Latte|Mocha/);
    });

    it("an edit repairs a stored split of an unknown mode, and logs that the split changed", async () => {
      const id = await added();
      await testDb.db.expense.update({
        where: { id },
        data: { splitMode: "percent" },
      });

      expect(await save({ ...input(), expenseId: id })).toEqual({
        ok: true,
        value: { id },
      });
      expect((await list())[0]?.split.mode).toBe("equal");
      const log = await listActivity(testDb.db, groupA);
      const edit =
        log.ok &&
        log.value.activities.find((a) => a.entry?.kind === "expense.updated");
      expect(edit && edit.entry?.data).toMatchObject({
        changes: { split: "unreadable" },
      });
    });

    it("an edit with another group's member in splitMemberIds changes nothing", async () => {
      const id = await added(splitInput("shares", ["2", "1", ""]));
      const before = await list();

      const result = await save({
        ...splitInput("shares", ["1", "1", "1"], {
          splitMemberIds: [aung.id, mya.id, inB.id],
        }),
        expenseId: id,
      });

      expect(result).toEqual({
        ok: false,
        error: {
          code: "VALIDATION",
          message: "Invalid input",
          fields: { splitMemberIds: "Choose only members of this group" },
        },
      });
      expect(await list()).toEqual(before);
    });

    describe("listExpenses: a stored split that does not fit its mode", () => {
      it.each([
        // A value, so only the mode check can reject it (with null the
        // exact/shares null check would).
        ["an unknown mode with values", "percent", 5n],
        ["exact with a null value", "exact", null],
        ["shares with a null value", "shares", null],
        ["equal with a value", "equal", 5n],
      ])("%s -> UNEXPECTED, logged", async (_, splitMode, value) => {
        const id = await added();
        await testDb.db.expense.update({ where: { id }, data: { splitMode } });
        await testDb.db.expenseParticipant.updateMany({
          where: { expenseId: id },
          data: { value },
        });

        expect(await listExpenses(testDb.db, groupA)).toEqual({
          ok: false,
          error: { code: "UNEXPECTED", message: UNEXPECTED_MESSAGE },
        });
        expect(errorSpy).toHaveBeenCalledWith(
          expect.stringContaining("[expense]"),
          expect.any(Error),
        );
      });

      it.each(["equal", "shares"])(
        "%s with a note -> UNEXPECTED, logged",
        async (splitMode) => {
          const id = await added(
            splitMode === "equal"
              ? input()
              : splitInput("shares", ["1", "1", ""]),
          );
          await testDb.db.expenseParticipant.updateMany({
            where: { expenseId: id },
            data: { note: "Latte" },
          });

          expect(await listExpenses(testDb.db, groupA)).toEqual({
            ok: false,
            error: { code: "UNEXPECTED", message: UNEXPECTED_MESSAGE },
          });
        },
      );
    });
  });

  describe("activity log", () => {
    async function entries(groupId: string) {
      const result = await listActivity(testDb.db, groupId);
      return result.ok
        ? result.value.activities.map((activity) => activity.entry)
        : [];
    }

    it("addExpense records expense.added with a snapshot of the expense", async () => {
      await addExpense(testDb.db, input());
      expect(await entries(groupA)).toEqual([
        {
          kind: "expense.added",
          data: {
            description: "Dinner",
            amount: "123450",
            payer: "Aung",
            participantCount: 2,
          },
        },
      ]);
    });

    it("records a blank description as null", async () => {
      await addExpense(
        testDb.db,
        input({
          description: "   ",
          payerId: mya.id,
          participantIds: [aung.id, mya.id, kyaw.id],
        }),
      );
      expect(await entries(groupA)).toEqual([
        {
          kind: "expense.added",
          data: {
            description: null,
            amount: "123450",
            payer: "Mya",
            participantCount: 3,
          },
        },
      ]);
    });

    it("records nothing when addExpense is rejected", async () => {
      await addExpense(testDb.db, input({ payerId: inB.id })); // other group
      await addExpense(testDb.db, input({ amount: "0" })); // VALIDATION
      await addExpense(testDb.db, input({ groupId: MISSING_ID })); // NOT_FOUND
      expect(await testDb.db.activity.count()).toBe(0);
    });

    it("updateExpense records expense.updated with the new values and the old description and amount", async () => {
      const id = await added();
      await save({
        ...input(),
        expenseId: id,
        amount: "5,000",
        description: "Taxi",
        payerId: mya.id,
        participantIds: [mya.id, kyaw.id, aung.id],
      });

      expect(await entries(groupA)).toContainEqual({
        kind: "expense.updated",
        data: {
          description: "Taxi",
          amount: "500000",
          payer: "Mya",
          participantCount: 3,
          before: { description: "Dinner", amount: "123450" },
          changes: {
            payer: { from: "Aung", to: "Mya" },
            split: {
              from: { mode: "equal", count: 2 },
              to: { mode: "equal", count: 3 },
              added: { names: ["Kyaw"], more: 0 },
              removed: { names: [], more: 0 },
              parts: { changes: [], more: 0 },
            },
          },
        },
      });
    });

    it("an edit of the date only saves it and records expense.updated", async () => {
      const id = await added();
      const savedDate = (await list())[0]?.date;

      const result = await save({
        ...input(),
        expenseId: id,
        date: "2026-12-01",
      });

      expect(result).toEqual({ ok: true, value: { id } });
      expect((await list())[0]?.date).toBe("2026-12-01");
      // Not [0]: the added and updated entries can share a createdAt, so
      // their order is not fixed (same as the other update test).
      expect(await entries(groupA)).toContainEqual({
        kind: "expense.updated",
        data: {
          description: "Dinner",
          amount: "123450",
          payer: "Aung",
          participantCount: 2,
          before: { description: "Dinner", amount: "123450" },
          changes: { date: { from: savedDate, to: "2026-12-01" } },
        },
      });
    });

    it("an edit that changes nothing records nothing and still succeeds", async () => {
      const id = await added();
      const before = await testDb.db.activity.count();

      // Same values; participants in another order; amount typed differently.
      const result = await save({
        ...input(),
        expenseId: id,
        amount: "1234.5",
        participantIds: [mya.id, aung.id],
      });

      expect(result).toEqual({ ok: true, value: { id } });
      expect(await testDb.db.activity.count()).toBe(before);
    });

    it("a rejected edit records nothing", async () => {
      const id = await added();
      const before = await testDb.db.activity.count();

      await save({
        ...input(),
        expenseId: id,
        amount: "0",
      });
      await save({
        ...input(),
        expenseId: id,
        payerId: inB.id,
      });
      await save({ ...input(), expenseId: MISSING_ID });

      expect(await testDb.db.activity.count()).toBe(before);
    });

    it("deleteExpense records expense.deleted with a snapshot of what was deleted", async () => {
      const id = await added({ participantIds: [aung.id, mya.id, kyaw.id] });
      await deleteExpense(testDb.db, { groupId: groupA, expenseId: id });

      expect(await entries(groupA)).toContainEqual({
        kind: "expense.deleted",
        data: {
          description: "Dinner",
          amount: "123450",
          payer: "Aung",
          participantCount: 3,
        },
      });
    });

    it("a rejected delete records nothing", async () => {
      await added();
      const before = await testDb.db.activity.count();

      await deleteExpense(testDb.db, {
        groupId: groupA,
        expenseId: MISSING_ID,
      });
      await deleteExpense(testDb.db, { groupId: groupA, expenseId: "x" });

      expect(await testDb.db.activity.count()).toBe(before);
    });
  });
});

describe("expense service (database failure)", () => {
  const boom = () => Promise.reject(new Error("boom: disk I/O error"));
  const failingDb = {
    $transaction: boom,
    expense: { findMany: boom },
  } as unknown as PrismaClient;

  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it.each([
    [
      "addExpense",
      () =>
        addExpense(failingDb, {
          groupId: MISSING_ID,
          payerId: MISSING_ID_2,
          amount: "1",
          date: "2026-12-11",
          timeZone: "Asia/Yangon",
          participantIds: [MISSING_ID_2],
        }),
    ],
    ["listExpenses", () => listExpenses(failingDb, MISSING_ID)],
    [
      "updateExpense",
      () =>
        updateExpense(failingDb, {
          groupId: MISSING_ID,
          expenseId: MISSING_ID_2,
          payerId: MISSING_ID_2,
          amount: "1",
          date: "2026-12-11",
          timeZone: "Asia/Yangon",
          participantIds: [MISSING_ID_2],
        }),
    ],
    [
      "deleteExpense",
      () =>
        deleteExpense(failingDb, {
          groupId: MISSING_ID,
          expenseId: MISSING_ID_2,
        }),
    ],
  ])(
    "%s returns a generic UNEXPECTED error and logs the details",
    async (name, call) => {
      const result = await call();

      expect(result).toEqual({
        ok: false,
        error: { code: "UNEXPECTED", message: UNEXPECTED_MESSAGE },
      });
      expect(JSON.stringify(result)).not.toContain("boom");
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining(`[expense] ${name} failed`),
        expect.any(Error),
      );
    },
  );
});

// Same race as deleteSettlement: the delete is counted.
describe("deleteExpense (row gone between read and delete)", () => {
  it("returns NOT_FOUND and writes no activity entry", async () => {
    const activityCreate = vi.fn();
    const fake: Record<string, unknown> = {
      expense: {
        findFirst: () =>
          Promise.resolve({
            amount: 100n,
            description: "Taxi",
            date: "2026-12-11",
            splitMode: "equal",
            createdAt: new Date("2026-12-11T05:00:00Z"),
            payer: { id: MISSING_ID, name: "Aung" },
            participants: [
              {
                value: null,
                note: null,
                member: { id: MISSING_ID, name: "Aung" },
              },
            ],
          }),
        deleteMany: () => Promise.resolve({ count: 0 }),
      },
      expenseParticipant: { deleteMany: () => Promise.resolve({ count: 0 }) },
      // Old copies are removed first, outside the transaction.
      deletedExpense: { deleteMany: () => Promise.resolve({ count: 0 }) },
      activity: { create: activityCreate },
    };
    fake.$transaction = (fn: (tx: unknown) => unknown) => fn(fake);

    expect(
      await deleteExpense(fake as unknown as PrismaClient, {
        groupId: MISSING_ID,
        expenseId: MISSING_ID_2,
      }),
    ).toEqual({
      ok: false,
      error: { code: "NOT_FOUND", message: "Expense not found" },
    });
    expect(activityCreate).not.toHaveBeenCalled();
  });
});
