import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listActivity } from "@/features/activity/service";
import { deleteGroup } from "@/features/group/service";
import { removeMember } from "@/features/member/service";
import type { PrismaClient } from "@/generated/prisma/client";
import { createTestDb, type TestDb } from "@/server/testDb";
import {
  addExpense,
  deleteExpense,
  listDeletedExpenses,
  listExpenses,
  purgeDeletedExpenses,
  restoreExpense,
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

describe("restoring a deleted expense (temp SQLite with migrations applied)", () => {
  let testDb: TestDb;
  let groupA: string;
  let groupB: string;
  let aung: { id: string; name: string };
  let mya: { id: string; name: string };
  let kyaw: { id: string; name: string };
  let errorSpy: ReturnType<typeof vi.spyOn>;
  let clock = Date.parse("2026-12-11T05:00:00Z");

  function at(ms: number) {
    clock = ms;
    vi.setSystemTime(new Date(ms));
  }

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

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    at(Date.parse("2026-12-11T05:00:00Z"));
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    testDb = createTestDb();
    groupA = (
      await testDb.db.group.create({ data: { name: "A", currency: "MMK" } })
    ).id;
    groupB = (
      await testDb.db.group.create({ data: { name: "B", currency: "MMK" } })
    ).id;
    aung = await member(groupA, "Aung");
    mya = await member(groupA, "Mya");
    kyaw = await member(groupA, "Kyaw");
  });

  afterEach(async () => {
    vi.useRealTimers();
    errorSpy.mockRestore();
    await testDb.cleanup();
  });

  async function addExact() {
    const result = await addExpense(testDb.db, {
      groupId: groupA,
      payerId: aung.id,
      amount: "9,000",
      description: "Lunch",
      date: "2026-12-10",
      timeZone: "Asia/Yangon",
      splitMode: "exact",
      participantIds: [],
      splitMemberIds: [aung.id, mya.id, kyaw.id],
      exactAmounts: ["2,000", "3,000", "4,000"],
      exactNotes: ["Rice", "", "Tea"],
    });
    if (!result.ok) throw new Error(`add failed: ${result.error.message}`);
    return result.value.id;
  }

  async function expenses(groupId = groupA) {
    const result = await listExpenses(testDb.db, groupId);
    if (!result.ok) throw new Error("list failed");
    return result.value;
  }

  async function rawExpense(id: string) {
    return testDb.db.expense.findUnique({
      where: { id },
      include: { participants: { orderBy: { memberId: "asc" } } },
    });
  }

  async function deleted(expenseId: string) {
    const result = await deleteExpense(testDb.db, {
      groupId: groupA,
      expenseId,
    });
    if (!result.ok) throw new Error("delete failed");
  }

  const restore = (expenseId: string, groupId = groupA) =>
    restoreExpense(testDb.db, { groupId, expenseId });

  it("puts the expense back as it was: same id, date, split, notes and createdAt", async () => {
    const id = await addExact();
    const before = await expenses();
    const row = await rawExpense(id);
    await deleted(id);
    expect(await expenses()).toEqual([]);

    at(clock + 2 * DAY);
    expect(await restore(id)).toEqual({ ok: true, value: { id } });
    expect(await expenses()).toEqual(before);
    expect(await rawExpense(id)).toEqual(row);
  });

  it("lists the copy until it is restored, newest first", async () => {
    const first = await addExact();
    const second = await addExact();
    await deleted(first);
    at(clock + 1000);
    await deleted(second);

    const listed = await listDeletedExpenses(testDb.db, groupA);
    expect(listed).toEqual({
      ok: true,
      value: [
        {
          id: second,
          description: "Lunch",
          amount: { amount: 9000n, currency: "MMK" },
          deletedAt: new Date(clock),
        },
        {
          id: first,
          description: "Lunch",
          amount: { amount: 9000n, currency: "MMK" },
          deletedAt: new Date(clock - 1000),
        },
      ],
    });

    await restore(second);
    const after = await listDeletedExpenses(testDb.db, groupA);
    expect(after.ok && after.value.map((e) => e.id)).toEqual([first]);
    expect(await listDeletedExpenses(testDb.db, groupB)).toEqual({
      ok: true,
      value: [],
    });
  });

  it("logs the restore with today's names", async () => {
    const id = await addExact();
    await deleted(id);
    await testDb.db.member.update({
      where: { id: aung.id },
      data: { name: "Aung Aung", nameKey: "aung aung" },
    });
    // Later than the delete's entry, so the log's order is fixed.
    at(clock + 1000);
    await restore(id);

    const log = await listActivity(testDb.db, groupA);
    expect(log.ok && log.value.activities[0].entry).toEqual({
      kind: "expense.restored",
      data: {
        description: "Lunch",
        amount: "9000",
        payer: "Aung Aung",
        participantCount: 3,
      },
    });
  });

  it("restores at most once, also when two restores run at the same time", async () => {
    const id = await addExact();
    await deleted(id);

    const results = await Promise.all([restore(id), restore(id)]);
    expect(results).toContainEqual({ ok: true, value: { id } });
    expect(results).toContainEqual(GONE);
    expect(await expenses()).toHaveLength(1);
    expect(await restore(id)).toEqual(GONE);
    const log = await listActivity(testDb.db, groupA);
    expect(
      log.ok &&
        log.value.activities.filter(
          (a) => a.entry?.kind === "expense.restored",
        ),
    ).toHaveLength(1);
  });

  it("refuses after 7 days, the same as a missing copy or another group's", async () => {
    const id = await addExact();
    await deleted(id);
    const deletedAt = clock;

    at(deletedAt + 7 * DAY - 1);
    const listed = await listDeletedExpenses(testDb.db, groupA);
    expect(listed.ok && listed.value).toHaveLength(1);
    expect(await restore(id, groupB)).toEqual(GONE);
    expect(await restore(MISSING_ID)).toEqual(GONE);

    at(deletedAt + 7 * DAY);
    expect(await listDeletedExpenses(testDb.db, groupA)).toEqual({
      ok: true,
      value: [],
    });
    expect(await restore(id)).toEqual(GONE);
    expect(await expenses()).toEqual([]);
  });

  it("refuses after 7 days even when removing old copies fails first", async () => {
    const id = await addExact();
    await deleted(id);
    at(clock + 8 * DAY);
    vi.spyOn(testDb.db.deletedExpense, "deleteMany").mockRejectedValueOnce(
      new Error("purge boom"),
    );

    expect(await restore(id)).toEqual(GONE);
    expect(await expenses()).toEqual([]);
  });

  it("removes copies past 7 days for good, and keeps younger ones", async () => {
    const old = await addExact();
    await deleted(old);
    at(clock + 7 * DAY);
    const young = await addExact();
    await deleted(young);

    const copies = await testDb.db.deletedExpense.findMany({
      select: { id: true },
    });
    expect(copies).toEqual([{ id: young }]);
  });

  it("a failed purge does not fail the delete", async () => {
    const id = await addExact();
    vi.spyOn(testDb.db.deletedExpense, "deleteMany").mockRejectedValueOnce(
      new Error("purge boom"),
    );
    expect(
      await deleteExpense(testDb.db, { groupId: groupA, expenseId: id }),
    ).toEqual({ ok: true, value: { id } });
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[expense] purgeDeletedExpenses failed"),
      expect.any(Error),
    );
  });

  it("refuses when someone in it was removed, naming them, and keeps the copy", async () => {
    const id = await addExact();
    await deleted(id);
    expect(
      await removeMember(testDb.db, { groupId: groupA, memberId: kyaw.id }),
    ).toMatchObject({ ok: true });

    const refused = {
      ok: false,
      error: {
        code: "CONFLICT",
        message: "Can't restore: Kyaw was removed from the group.",
      },
    };
    expect(await restore(id)).toEqual(refused);
    expect(await restore(id)).toEqual(refused);
    expect(await testDb.db.deletedExpense.count()).toBe(1);
  });

  it("restores an expense dated a year back, outside Add expense's date range", async () => {
    const result = await addExpense(testDb.db, {
      groupId: groupA,
      payerId: aung.id,
      amount: "1,000",
      date: "2025-12-11",
      timeZone: "Asia/Yangon",
      participantIds: [aung.id, mya.id],
    });
    if (!result.ok) throw new Error("add failed");
    await deleted(result.value.id);
    at(clock + DAY);

    expect(await restore(result.value.id)).toEqual({
      ok: true,
      value: { id: result.value.id },
    });
    expect((await expenses()).map((e) => e.date)).toEqual(["2025-12-11"]);
  });

  it("two deletes at the same time: one deletes, the other gets NOT_FOUND", async () => {
    const id = await addExact();
    const input = { groupId: groupA, expenseId: id };
    const both = await Promise.all([
      deleteExpense(testDb.db, input),
      deleteExpense(testDb.db, input),
    ]);
    expect(both.map((r) => (r.ok ? "ok" : r.error.code)).sort()).toEqual([
      "NOT_FOUND",
      "ok",
    ]);
    expect(await testDb.db.deletedExpense.count()).toBe(1);
  });

  it("deleting the group removes its copies too, and only its own", async () => {
    const id = await addExact();
    await deleted(id);
    const copy = await testDb.db.deletedExpense.findUniqueOrThrow({
      where: { id },
    });
    const otherId = "8c9d0e1f-2a3b-4c4d-8e5f-6a7b8c9d0e1f";
    await testDb.db.deletedExpense.create({
      data: {
        id: otherId,
        groupId: groupB,
        data: copy.data,
        deletedAt: new Date(),
      },
    });
    expect(await deleteGroup(testDb.db, { groupId: groupA })).toEqual({
      ok: true,
      value: { id: groupA },
    });
    expect(
      await testDb.db.deletedExpense.findMany({ select: { id: true } }),
    ).toEqual([{ id: otherId }]);
  });

  it("names everyone removed since", async () => {
    const id = await addExact();
    await deleted(id);
    await removeMember(testDb.db, { groupId: groupA, memberId: mya.id });
    await removeMember(testDb.db, { groupId: groupA, memberId: kyaw.id });
    expect(await restore(id)).toEqual({
      ok: false,
      error: {
        code: "CONFLICT",
        message: "Can't restore: Mya, Kyaw were removed from the group.",
      },
    });
  });

  it("refuses to delete an expense with a corrupt split mode, deleting nothing", async () => {
    const id = await addExact();
    await testDb.db.expense.update({
      where: { id },
      data: { splitMode: "percent" },
    });
    const result = await deleteExpense(testDb.db, {
      groupId: groupA,
      expenseId: id,
    });
    expect(!result.ok && result.error.code).toBe("UNEXPECTED");
    expect(await testDb.db.expense.count()).toBe(1);
    expect(await testDb.db.expenseParticipant.count()).toBe(3);
    expect(await testDb.db.deletedExpense.count()).toBe(0);
  });

  async function badCopy() {
    const id = "6a7b8c9d-0e1f-4a2b-8c3d-4e5f6a7b8c9d";
    await testDb.db.deletedExpense.create({
      data: {
        id,
        groupId: groupA,
        data: '{"amount":"1.5"}',
        deletedAt: new Date(),
      },
    });
    return id;
  }

  it("leaves a copy that does not parse out of the list, and logs it", async () => {
    await badCopy();
    expect(await listDeletedExpenses(testDb.db, groupA)).toEqual({
      ok: true,
      value: [],
    });
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[expense] deleted expense copy does not parse"),
      expect.anything(),
    );
  });

  it("gives a copy that does not parse UNEXPECTED, and keeps it", async () => {
    const id = await badCopy();
    expect(await restore(id)).toEqual({
      ok: false,
      error: {
        code: "UNEXPECTED",
        message: "Something went wrong. Please try again.",
      },
    });
    expect(await testDb.db.deletedExpense.count()).toBe(1);
  });

  it("purgeDeletedExpenses removes only copies past 7 days, in every group", async () => {
    const old = await addExact();
    await deleted(old);
    const oldCopy = await testDb.db.deletedExpense.findUniqueOrThrow({
      where: { id: old },
    });
    await testDb.db.deletedExpense.create({
      data: {
        id: "7b8c9d0e-1f2a-4b3c-9d4e-5f6a7b8c9d0e",
        groupId: groupB,
        data: oldCopy.data,
        deletedAt: new Date(clock),
      },
    });
    const young = await addExact();
    await testDb.db.deletedExpense.create({
      data: {
        id: young,
        groupId: groupA,
        data: oldCopy.data,
        deletedAt: new Date(clock + DAY),
      },
    });

    await purgeDeletedExpenses(testDb.db, new Date(clock + 7 * DAY));
    expect(
      await testDb.db.deletedExpense.findMany({ select: { id: true } }),
    ).toEqual([{ id: young }]);
  });

  it("purgeDeletedExpenses logs a failure and does not throw", async () => {
    vi.spyOn(testDb.db.deletedExpense, "deleteMany").mockRejectedValueOnce(
      new Error("purge boom"),
    );
    await expect(
      purgeDeletedExpenses(testDb.db, new Date()),
    ).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[expense] purgeDeletedExpenses failed"),
      expect.any(Error),
    );
  });

  it("listDeletedExpenses rejects a malformed id with VALIDATION", async () => {
    const result = await listDeletedExpenses(testDb.db, "x");
    expect(!result.ok && result.error.code).toBe("VALIDATION");
  });

  it("a failing db gives UNEXPECTED (logged), for the list and for restore", async () => {
    const boom = () => Promise.reject(new Error("boom"));
    const fake = {
      deletedExpense: { findMany: boom, deleteMany: boom },
      $transaction: boom,
    } as unknown as PrismaClient;
    const unexpected = {
      ok: false,
      error: {
        code: "UNEXPECTED",
        message: "Something went wrong. Please try again.",
      },
    };
    expect(await listDeletedExpenses(fake, groupA)).toEqual(unexpected);
    expect(
      await restoreExpense(fake, { groupId: groupA, expenseId: MISSING_ID }),
    ).toEqual(unexpected);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining("[expense] restoreExpense failed"),
      expect.any(Error),
    );
  });

  it.each([
    [{ groupId: "x", expenseId: MISSING_ID }],
    [{ expenseId: MISSING_ID }],
  ])("rejects malformed input %j with VALIDATION", async (bad) => {
    const result = await restoreExpense(testDb.db, bad);
    expect(!result.ok && result.error.code).toBe("VALIDATION");
  });
});
