import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listActivity } from "@/features/activity/service";
import { deleteGroup } from "@/features/group/service";
import { removeMember } from "@/features/member/service";
import { createTestDb, type TestDb } from "@/server/testDb";
import {
  addExpense,
  deleteExpense,
  listDeletedExpenses,
  listExpenses,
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
    expect(log.ok && log.value[0].entry).toEqual({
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
      log.ok && log.value.filter((a) => a.entry?.kind === "expense.restored"),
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
      expect.stringContaining("[expense]"),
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
        message: "Can't restore: Kyaw is no longer in the group.",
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
    const both = await Promise.all(
      [deleted(id), deleted(id)].map((p) =>
        p.then(
          () => "ok",
          () => "fail",
        ),
      ),
    );
    expect(both.sort()).toEqual(["fail", "ok"]);
    expect(await testDb.db.deletedExpense.count()).toBe(1);
  });

  it("deleting the group removes its copies too", async () => {
    const id = await addExact();
    await deleted(id);
    expect(await deleteGroup(testDb.db, { groupId: groupA })).toEqual({
      ok: true,
      value: { id: groupA },
    });
    expect(await testDb.db.deletedExpense.count()).toBe(0);
  });

  it.each([
    [{ groupId: "x", expenseId: MISSING_ID }],
    [{ expenseId: MISSING_ID }],
  ])("rejects malformed input %j with VALIDATION", async (bad) => {
    const result = await restoreExpense(testDb.db, bad);
    expect(!result.ok && result.error.code).toBe("VALIDATION");
  });
});
