import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  GROUP_NAME_MAX_LENGTH,
  MEMBER_NAME_MAX_LENGTH,
  PARTICIPANTS_MAX,
} from "@/lib/limits";
import { idSchema, parseWith } from "@/lib/validation";
import { createTestDb, type TestDb } from "@/server/testDb";
import { listActivity } from "@/features/activity/service";
import { addExpense } from "@/features/expense/service";
import { listMembers } from "@/features/member/service";
import { addSettlement } from "@/features/settlement/service";
import { RECENT_GROUPS_MAX } from "./recentGroups";
import {
  createGroup,
  deleteGroup,
  getGroup,
  getGroupsOverview,
  getGroupsUpdatedAt,
  renameGroup,
} from "./service";

/** Valid-looking UUID v4 that is never inserted. */
const MISSING_ID = "3f2b8c1e-9a4d-4e2f-8b6a-1c2d3e4f5a6b";
const UNEXPECTED_MESSAGE = "Something went wrong. Please try again.";

describe("group service (temp SQLite with migrations applied)", () => {
  let testDb: TestDb;

  beforeEach(() => {
    testDb = createTestDb();
  });

  afterEach(async () => {
    await testDb.cleanup();
  });

  describe("createGroup", () => {
    it("creates a group that getGroup reads back", async () => {
      const created = await createGroup(testDb.db, {
        name: "Trip to Bagan",
        currency: "USD",
      });

      expect(created).toEqual({
        ok: true,
        value: {
          id: expect.any(String),
          name: "Trip to Bagan",
          currency: "USD",
        },
      });
      if (!created.ok) return;
      expect(parseWith(idSchema, created.value.id).ok).toBe(true);
      expect(await getGroup(testDb.db, created.value.id)).toEqual(created);
    });

    it("stores the trimmed name", async () => {
      const created = await createGroup(testDb.db, {
        name: "  Trip  ",
        currency: "MMK",
      });
      expect(created.ok && created.value.name).toBe("Trip");

      const rows = await testDb.db.group.findMany();
      expect(rows.map((row) => row.name)).toEqual(["Trip"]);
    });

    it("round-trips a Burmese name unchanged", async () => {
      const name = "မန္တလေး ခရီးစဉ်";
      const created = await createGroup(testDb.db, { name, currency: "MMK" });
      if (!created.ok) throw new Error("expected ok");

      const read = await getGroup(testDb.db, created.value.id);
      expect(read.ok && read.value.name).toBe(name);
      const row = await testDb.db.group.findUnique({
        where: { id: created.value.id },
      });
      expect(Buffer.from(row!.name)).toEqual(Buffer.from(name));
    });

    it("gives two groups different UUID v4 ids", async () => {
      const a = await createGroup(testDb.db, { name: "A", currency: "MMK" });
      const b = await createGroup(testDb.db, { name: "B", currency: "KHR" });
      if (!a.ok || !b.ok) throw new Error("expected ok");

      expect(a.value.id).not.toBe(b.value.id);
      expect(parseWith(idSchema, a.value.id).ok).toBe(true);
      expect(parseWith(idSchema, b.value.id).ok).toBe(true);
    });

    it.each([
      ["blank name", { name: "", currency: "MMK" }, ["name"]],
      ["whitespace-only name", { name: "   ", currency: "MMK" }, ["name"]],
      [
        "too-long name",
        { name: "a".repeat(GROUP_NAME_MAX_LENGTH + 1), currency: "MMK" },
        ["name"],
      ],
      ["bad currency", { name: "Trip", currency: "EUR" }, ["currency"]],
      ["empty object", {}, ["currency", "name"]],
    ])("rejects %s and inserts nothing", async (_, input, expectedFields) => {
      const result = await createGroup(testDb.db, input);

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe("VALIDATION");
      expect(Object.keys(result.error.fields ?? {}).sort()).toEqual(
        expectedFields,
      );
      expect(await testDb.db.group.count()).toBe(0);
    });

    it("creates the members with the group, in the order typed", async () => {
      const created = await createGroup(testDb.db, {
        name: "Trip",
        currency: "MMK",
        members: ["Su", " Aung ", ""],
      });
      if (!created.ok) throw new Error("expected ok");

      const members = await listMembers(testDb.db, created.value.id);
      expect(members.ok && members.value.map((m) => m.name)).toEqual([
        "Su",
        "Aung",
      ]);
      const rows = await testDb.db.member.findMany({
        orderBy: { name: "asc" },
      });
      expect(rows.map((row) => row.nameKey)).toEqual(["aung", "su"]);
    });

    it("logs group.created, then member.added per member in order", async () => {
      const created = await createGroup(testDb.db, {
        name: "Trip",
        currency: "MMK",
        members: ["Su", "Aung"],
      });
      if (!created.ok) throw new Error("expected ok");

      const activity = await listActivity(testDb.db, created.value.id);
      if (!activity.ok) throw new Error("expected ok");
      // Newest first.
      expect(activity.value.activities.map((a) => a.entry)).toEqual([
        { kind: "member.added", data: { name: "Aung" } },
        { kind: "member.added", data: { name: "Su" } },
        { kind: "group.created", data: { name: "Trip" } },
      ]);
    });

    it("creates no members when the list is empty or missing", async () => {
      await createGroup(testDb.db, { name: "A", currency: "MMK", members: [] });
      await createGroup(testDb.db, { name: "B", currency: "MMK" });
      expect(await testDb.db.member.count()).toBe(0);
      expect(await testDb.db.group.count()).toBe(2);
    });

    it.each([
      ["a name twice", ["Aung", "aung"]],
      ["a too-long name", ["Su", "a".repeat(MEMBER_NAME_MAX_LENGTH + 1)]],
      [
        "too many",
        Array.from({ length: PARTICIPANTS_MAX + 1 }, (_, i) => `m${i}`),
      ],
    ])("rejects %s and writes nothing", async (_, members) => {
      const result = await createGroup(testDb.db, {
        name: "Trip",
        currency: "MMK",
        members,
      });
      expect(result.ok).toBe(false);
      expect(!result.ok && Object.keys(result.error.fields ?? {})).toEqual([
        "members",
      ]);
      expect(await testDb.db.group.count()).toBe(0);
      expect(await testDb.db.member.count()).toBe(0);
      expect(await testDb.db.activity.count()).toBe(0);
    });

    it.each([[null], ["nope"], [42]])(
      "rejects non-object input %j and inserts nothing",
      async (input) => {
        const result = await createGroup(testDb.db, input);
        expect(result.ok).toBe(false);
        expect(!result.ok && result.error.code).toBe("VALIDATION");
        expect(await testDb.db.group.count()).toBe(0);
      },
    );
  });

  describe("getGroup", () => {
    it("returns NOT_FOUND for a valid id that does not exist", async () => {
      const result = await getGroup(testDb.db, MISSING_ID);
      expect(result.ok).toBe(false);
      expect(!result.ok && result.error.code).toBe("NOT_FOUND");
    });

    it("finds a group from an uppercase id (a link someone retyped)", async () => {
      const created = await createGroup(testDb.db, {
        name: "Trip to Bagan",
        currency: "USD",
      });
      if (!created.ok) throw new Error("setup failed");

      expect(await getGroup(testDb.db, created.value.id.toUpperCase())).toEqual(
        created,
      );
    });

    it.each([["not-an-id"], [""], [` ${MISSING_ID}`], [42], [undefined]])(
      "returns VALIDATION for malformed id %j",
      async (id) => {
        const result = await getGroup(testDb.db, id);
        expect(result.ok).toBe(false);
        expect(!result.ok && result.error.code).toBe("VALIDATION");
      },
    );

    it("returns UNEXPECTED (and logs) when a stored currency is unsupported", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const row = await testDb.db.group.create({
        data: { name: "Old", currency: "EUR" },
      });

      expect(await getGroup(testDb.db, row.id)).toEqual({
        ok: false,
        error: { code: "UNEXPECTED", message: UNEXPECTED_MESSAGE },
      });
      expect(errorSpy).toHaveBeenCalled();
      errorSpy.mockRestore();
    });
  });

  describe("renameGroup", () => {
    async function newGroup(name = "Trip", currency = "MMK") {
      const created = await createGroup(testDb.db, { name, currency });
      if (!created.ok) throw new Error("expected ok");
      return created.value;
    }

    it("stores the trimmed name, which getGroup reads back", async () => {
      const group = await newGroup("Trip", "USD");

      const renamed = await renameGroup(testDb.db, {
        groupId: group.id,
        name: "  Bagan 2026  ",
      });

      const expected = {
        ok: true,
        value: { id: group.id, name: "Bagan 2026", currency: "USD" },
      };
      expect(renamed).toEqual(expected);
      expect(await getGroup(testDb.db, group.id)).toEqual(expected);
    });

    it("round-trips a Burmese name unchanged", async () => {
      const group = await newGroup();
      const name = "မန္တလေး ခရီးစဉ်";

      await renameGroup(testDb.db, { groupId: group.id, name });

      const read = await getGroup(testDb.db, group.id);
      expect(read.ok && read.value.name).toBe(name);
    });

    it("finds the group from an uppercase id", async () => {
      const group = await newGroup();

      const renamed = await renameGroup(testDb.db, {
        groupId: group.id.toUpperCase(),
        name: "Bagan",
      });

      expect(renamed).toEqual({
        ok: true,
        value: { id: group.id, name: "Bagan", currency: "MMK" },
      });
    });

    it("changes only that group", async () => {
      const group = await newGroup("Trip");
      const other = await newGroup("Other");

      await renameGroup(testDb.db, { groupId: group.id, name: "Bagan" });

      expect(await getGroup(testDb.db, other.id)).toEqual({
        ok: true,
        value: other,
      });
    });

    it("returns UNEXPECTED (and logs) for a stored unsupported currency, and changes nothing", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const row = await testDb.db.group.create({
        data: { name: "Old", currency: "EUR" },
      });

      expect(
        await renameGroup(testDb.db, { groupId: row.id, name: "New" }),
      ).toEqual({
        ok: false,
        error: { code: "UNEXPECTED", message: UNEXPECTED_MESSAGE },
      });
      expect(errorSpy).toHaveBeenCalled();
      errorSpy.mockRestore();
      const stored = await testDb.db.group.findUnique({
        where: { id: row.id },
      });
      expect(stored?.name).toBe("Old");
      expect(await testDb.db.activity.count()).toBe(0);
    });

    it("returns NOT_FOUND for a valid id that does not exist, and writes nothing", async () => {
      expect(
        await renameGroup(testDb.db, { groupId: MISSING_ID, name: "Bagan" }),
      ).toEqual({
        ok: false,
        error: { code: "NOT_FOUND", message: "Group not found" },
      });
      expect(await testDb.db.activity.count()).toBe(0);
    });

    it("returns VALIDATION for a malformed id", async () => {
      const result = await renameGroup(testDb.db, {
        groupId: "not-a-uuid",
        name: "Bagan",
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe("VALIDATION");
      expect(Object.keys(result.error.fields ?? {})).toEqual(["groupId"]);
    });

    it.each([
      ["blank", " "],
      ["too long", "a".repeat(GROUP_NAME_MAX_LENGTH + 1)],
    ])("rejects a %s name and changes nothing", async (_, name) => {
      const group = await newGroup("Trip");

      const result = await renameGroup(testDb.db, {
        groupId: group.id,
        name,
      });

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.code).toBe("VALIDATION");
      expect(Object.keys(result.error.fields ?? {})).toEqual(["name"]);
      const read = await getGroup(testDb.db, group.id);
      expect(read.ok && read.value.name).toBe("Trip");
      expect(await testDb.db.activity.count()).toBe(1);
    });
  });

  describe("deleteGroup", () => {
    /**
     * A group with every kind of child row: members, an expense with its
     * participants, a settlement and activity entries (group.created from
     * createGroup, plus one written directly).
     */
    async function groupWithEverything(name: string) {
      const created = await createGroup(testDb.db, { name, currency: "MMK" });
      if (!created.ok) throw new Error("expected ok");
      const groupId = created.value.id;
      const [aung, bo] = await Promise.all(
        ["Aung", "Bo"].map((member) =>
          testDb.db.member.create({
            data: { groupId, name: member, nameKey: member.toLowerCase() },
          }),
        ),
      );
      await testDb.db.expense.create({
        data: {
          groupId,
          payerId: aung.id,
          amount: 100n,
          date: "2026-12-11",
          participants: {
            create: [{ memberId: aung.id }, { memberId: bo.id }],
          },
        },
      });
      await testDb.db.settlement.create({
        data: { groupId, fromId: bo.id, toId: aung.id, amount: 50n },
      });
      await testDb.db.activity.create({
        data: { groupId, kind: "member.added", data: '{"name":"Aung"}' },
      });
      return groupId;
    }

    /** Every row of one group, in every table, in a fixed order. */
    async function rowsOf(groupId: string) {
      const db = testDb.db;
      const byId = { orderBy: { id: "asc" as const } };
      return {
        group: await db.group.findMany({ where: { id: groupId } }),
        members: await db.member.findMany({ where: { groupId }, ...byId }),
        expenses: await db.expense.findMany({ where: { groupId }, ...byId }),
        participants: await db.expenseParticipant.findMany({
          where: { expense: { groupId } },
          orderBy: [{ expenseId: "asc" }, { memberId: "asc" }],
        }),
        settlements: await db.settlement.findMany({
          where: { groupId },
          ...byId,
        }),
        activities: await db.activity.findMany({ where: { groupId }, ...byId }),
      };
    }

    it("deletes the group and all its rows, and leaves another group exactly as it was", async () => {
      const groupA = await groupWithEverything("A");
      const groupB = await groupWithEverything("B");
      const before = await rowsOf(groupB);
      // The fixture really has rows of every kind in both groups.
      for (const rows of [await rowsOf(groupA), before]) {
        expect(rows.group).toHaveLength(1);
        expect(rows.members).toHaveLength(2);
        expect(rows.expenses).toHaveLength(1);
        expect(rows.participants).toHaveLength(2);
        expect(rows.settlements).toHaveLength(1);
        expect(rows.activities).toHaveLength(2);
      }

      const result = await deleteGroup(testDb.db, { groupId: groupA });

      expect(result).toEqual({ ok: true, value: { id: groupA } });
      expect(await rowsOf(groupA)).toEqual({
        group: [],
        members: [],
        expenses: [],
        participants: [],
        settlements: [],
        activities: [],
      });
      expect(await rowsOf(groupB)).toEqual(before);
      expect(await getGroup(testDb.db, groupA)).toEqual({
        ok: false,
        error: { code: "NOT_FOUND", message: "Group not found" },
      });
    });

    it("deletes a group with no child rows besides its first activity entry", async () => {
      const created = await createGroup(testDb.db, {
        name: "Empty",
        currency: "USD",
      });
      if (!created.ok) throw new Error("expected ok");

      expect(
        await deleteGroup(testDb.db, { groupId: created.value.id }),
      ).toEqual({ ok: true, value: { id: created.value.id } });
      expect(await testDb.db.group.count()).toBe(0);
      expect(await testDb.db.activity.count()).toBe(0);
    });

    it("finds the group from an uppercase id", async () => {
      const groupId = await groupWithEverything("A");

      const result = await deleteGroup(testDb.db, {
        groupId: groupId.toUpperCase(),
      });

      expect(result).toEqual({ ok: true, value: { id: groupId } });
      expect(await testDb.db.group.count()).toBe(0);
    });

    it("returns NOT_FOUND for a valid id that does not exist (or was already deleted), and changes nothing else", async () => {
      const groupB = await groupWithEverything("B");
      const before = await rowsOf(groupB);
      const notFound = {
        ok: false,
        error: { code: "NOT_FOUND", message: "Group not found" },
      };

      expect(await deleteGroup(testDb.db, { groupId: MISSING_ID })).toEqual(
        notFound,
      );
      const groupA = await groupWithEverything("A");
      await deleteGroup(testDb.db, { groupId: groupA });
      expect(await deleteGroup(testDb.db, { groupId: groupA })).toEqual(
        notFound,
      );
      expect(await rowsOf(groupB)).toEqual(before);
    });

    // All or nothing: a step that fails after earlier deletes (activity,
    // settlements, expenses) rolls them back. The real DB, with only the
    // transaction's member delete made to fail.
    it("deletes nothing when a step fails partway, and returns UNEXPECTED", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const groupA = await groupWithEverything("A");
      const before = await rowsOf(groupA);
      const real = testDb.db;
      const failingMemberDelete = {
        $transaction: (fn: (tx: unknown) => Promise<unknown>) =>
          real.$transaction((tx) =>
            fn(
              new Proxy(tx, {
                get: (target, key) =>
                  key === "member"
                    ? {
                        deleteMany: () =>
                          Promise.reject(new Error("boom: member delete")),
                      }
                    : Reflect.get(target, key),
              }),
            ),
          ),
      } as unknown as PrismaClient;

      const result = await deleteGroup(failingMemberDelete, {
        groupId: groupA,
      });

      expect(result).toEqual({
        ok: false,
        error: { code: "UNEXPECTED", message: UNEXPECTED_MESSAGE },
      });
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining("[group]"),
        expect.any(Error),
      );
      errorSpy.mockRestore();
      expect(await rowsOf(groupA)).toEqual(before);
    });

    it.each([["not-a-uuid"], [""], [undefined]])(
      "returns VALIDATION for groupId %j and deletes nothing",
      async (groupId) => {
        await groupWithEverything("A");

        const result = await deleteGroup(testDb.db, { groupId });

        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.error.code).toBe("VALIDATION");
        expect(Object.keys(result.error.fields ?? {})).toEqual(["groupId"]);
        expect(await testDb.db.group.count()).toBe(1);
        expect(await testDb.db.member.count()).toBe(2);
      },
    );
  });

  describe("activity log", () => {
    async function entries(groupId: string) {
      const result = await listActivity(testDb.db, groupId);
      return result.ok
        ? result.value.activities.map((activity) => activity.entry)
        : [];
    }

    it("createGroup records group.created with the group's name", async () => {
      const created = await createGroup(testDb.db, {
        name: "ပုဂံ ခရီးစဉ်",
        currency: "MMK",
      });
      if (!created.ok) throw new Error("expected ok");

      expect(await entries(created.value.id)).toEqual([
        { kind: "group.created", data: { name: "ပုဂံ ခရီးစဉ်" } },
      ]);
    });

    it("renameGroup records group.renamed with the old and the new name", async () => {
      const created = await createGroup(testDb.db, {
        name: "Trip",
        currency: "MMK",
      });
      if (!created.ok) throw new Error("expected ok");

      await renameGroup(testDb.db, {
        groupId: created.value.id,
        name: " ပုဂံ ခရီးစဉ် ",
      });

      // Entries written in the same millisecond have no fixed order (ties
      // fall back to random ids), so check the contents, not the order.
      const list = await entries(created.value.id);
      expect(list).toHaveLength(2);
      expect(list).toEqual(
        expect.arrayContaining([
          { kind: "group.renamed", data: { from: "Trip", to: "ပုဂံ ခရီးစဉ်" } },
          { kind: "group.created", data: { name: "Trip" } },
        ]),
      );
    });

    it("renameGroup to the same name succeeds and records nothing", async () => {
      const created = await createGroup(testDb.db, {
        name: "Trip",
        currency: "MMK",
      });
      if (!created.ok) throw new Error("expected ok");

      const renamed = await renameGroup(testDb.db, {
        groupId: created.value.id,
        name: "  Trip ",
      });

      expect(renamed).toEqual({ ok: true, value: created.value });
      expect(await entries(created.value.id)).toEqual([
        { kind: "group.created", data: { name: "Trip" } },
      ]);
    });

    it("renameGroup records a change of case only", async () => {
      const created = await createGroup(testDb.db, {
        name: "trip",
        currency: "MMK",
      });
      if (!created.ok) throw new Error("expected ok");

      await renameGroup(testDb.db, { groupId: created.value.id, name: "Trip" });

      // No fixed order within one millisecond, as above.
      const list = await entries(created.value.id);
      expect(list).toHaveLength(2);
      expect(list).toEqual(
        expect.arrayContaining([
          { kind: "group.renamed", data: { from: "trip", to: "Trip" } },
          { kind: "group.created", data: { name: "trip" } },
        ]),
      );
    });

    it("records nothing when createGroup is rejected", async () => {
      await createGroup(testDb.db, { name: " ", currency: "MMK" });
      expect(await testDb.db.activity.count()).toBe(0);
    });
  });

  describe("getGroupsUpdatedAt", () => {
    /** A group row with its own createdAt and activity rows at fixed times. */
    async function groupAt(createdAt: string, activityTimes: string[]) {
      const { id } = await testDb.db.group.create({
        data: { name: "G", currency: "MMK", createdAt: new Date(createdAt) },
        select: { id: true },
      });
      for (const time of activityTimes) {
        await testDb.db.activity.create({
          data: {
            groupId: id,
            kind: "group.created",
            data: "{}",
            createdAt: new Date(time),
          },
        });
      }
      return id;
    }

    it("gives each group its newest activity time", async () => {
      const a = await groupAt("2026-12-01T00:00:00Z", [
        "2026-12-01T00:00:00Z",
        "2026-12-16T09:30:00Z",
        "2026-12-10T00:00:00Z",
      ]);
      const b = await groupAt("2026-11-20T00:00:00Z", ["2026-11-20T00:00:00Z"]);

      expect(await getGroupsUpdatedAt(testDb.db, [a, b])).toEqual({
        ok: true,
        value: {
          [a]: new Date("2026-12-16T09:30:00Z"),
          [b]: new Date("2026-11-20T00:00:00Z"),
        },
      });
    });

    it("falls back to the group's createdAt when it has no activity", async () => {
      const id = await groupAt("2026-10-05T12:00:00Z", []);
      expect(await getGroupsUpdatedAt(testDb.db, [id])).toEqual({
        ok: true,
        value: { [id]: new Date("2026-10-05T12:00:00Z") },
      });
    });

    it("moves when the group changes", async () => {
      const created = await createGroup(testDb.db, {
        name: "Trip",
        currency: "MMK",
      });
      if (!created.ok) throw new Error("expected ok");
      const id = created.value.id;
      const before = await getGroupsUpdatedAt(testDb.db, [id]);
      if (!before.ok) throw new Error("expected ok");

      await new Promise((resolve) => setTimeout(resolve, 5));
      await renameGroup(testDb.db, { groupId: id, name: "Bagan" });
      const after = await getGroupsUpdatedAt(testDb.db, [id]);
      if (!after.ok) throw new Error("expected ok");

      expect(after.value[id].getTime()).toBeGreaterThan(
        before.value[id].getTime(),
      );
    });

    it("leaves out ids with no group, and an empty list is empty", async () => {
      expect(await getGroupsUpdatedAt(testDb.db, [MISSING_ID])).toEqual({
        ok: true,
        value: {},
      });
      expect(await getGroupsUpdatedAt(testDb.db, [])).toEqual({
        ok: true,
        value: {},
      });
    });

    it.each([
      ["not an array", MISSING_ID],
      ["a malformed id", ["not-a-uuid"]],
      [
        "more than a device keeps",
        Array.from({ length: RECENT_GROUPS_MAX + 1 }, () => MISSING_ID),
      ],
    ])("rejects %s with VALIDATION", async (_, input) => {
      const result = await getGroupsUpdatedAt(testDb.db, input);
      expect(result.ok || result.error.code).toBe("VALIDATION");
    });

    // A full list on one device (RECENT_GROUPS_MAX).
    it(`takes ${RECENT_GROUPS_MAX} ids`, async () => {
      const ids = Array.from({ length: RECENT_GROUPS_MAX }, () => MISSING_ID);
      expect((await getGroupsUpdatedAt(testDb.db, ids)).ok).toBe(true);
    });
  });

  describe("getGroupsOverview", () => {
    async function group(name: string, currency: string, members: string[]) {
      const created = await createGroup(testDb.db, {
        name,
        currency,
        members,
      });
      if (!created.ok) throw new Error("expected ok");
      const listed = await listMembers(testDb.db, created.value.id);
      if (!listed.ok) throw new Error("expected ok");
      return { id: created.value.id, members: listed.value };
    }

    async function expense(
      groupId: string,
      payerId: string,
      amount: string,
      participantIds: string[],
    ) {
      const added = await addExpense(testDb.db, {
        groupId,
        payerId,
        amount,
        description: "Coffee",
        date: "2026-12-11",
        timeZone: "Asia/Yangon",
        participantIds,
      });
      if (!added.ok) throw new Error("expected ok");
    }

    it("gives each group its own summary line and status", async () => {
      const trip = await group("Trip", "USD", ["Aung", "Bo Bo", "Ellie"]);
      const [aung, bobo, ellie] = trip.members;
      // Aung pays 30.00 for three: Bo Bo and Ellie each owe him 10.00.
      await expense(trip.id, aung.id, "30.00", [aung.id, bobo.id, ellie.id]);
      const house = await group("House", "MMK", ["Su", "Nay"]);
      const [su, nay] = house.members;
      // Su pays 10,000 for both; Nay pays her 5,000 back: settled.
      await expense(house.id, su.id, "10,000", [su.id, nay.id]);
      const paid = await addSettlement(testDb.db, {
        groupId: house.id,
        fromId: nay.id,
        toId: su.id,
        amount: "5,000",
        lastPaymentId: "",
      });
      if (!paid.ok) throw new Error("expected ok");
      const empty = await group("Badminton", "MMK", ["Ko Ko"]);

      expect(
        await getGroupsOverview(testDb.db, [trip.id, house.id, empty.id]),
      ).toEqual({
        ok: true,
        value: {
          [trip.id]: {
            summary: "USD · 3 members · 30.00 spent",
            status: "settle",
            toSettle: 2,
            standings: {
              [aung.id]: { status: "settled", label: "You get back 20.00 USD" },
              [bobo.id]: { status: "settle", label: "You owe 10.00 USD" },
              [ellie.id]: { status: "settle", label: "You owe 10.00 USD" },
            },
          },
          [house.id]: {
            summary: "MMK · 2 members · 10,000 spent",
            status: "settled",
            toSettle: 0,
            standings: {},
          },
          [empty.id]: {
            summary: "MMK · 1 member",
            status: "empty",
            toSettle: 0,
            standings: {},
          },
        },
      });
    });

    it("leaves out ids with no group, and an empty list is empty", async () => {
      const real = await group("Trip", "MMK", ["Aung"]);
      expect(await getGroupsOverview(testDb.db, [MISSING_ID, real.id])).toEqual(
        {
          ok: true,
          value: {
            [real.id]: {
              summary: "MMK · 1 member",
              status: "empty",
              toSettle: 0,
              standings: {},
            },
          },
        },
      );
      expect(await getGroupsOverview(testDb.db, [])).toEqual({
        ok: true,
        value: {},
      });
    });

    it("leaves out a group that fails to load and answers the others", async () => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const real = await group("Trip", "MMK", ["Aung"]);
      // A stored currency the app does not support: getGroup fails (UNEXPECTED).
      const { id: broken } = await testDb.db.group.create({
        data: { name: "Old", currency: "XXX" },
        select: { id: true },
      });

      expect(await getGroupsOverview(testDb.db, [broken, real.id])).toEqual({
        ok: true,
        value: {
          [real.id]: {
            summary: "MMK · 1 member",
            status: "empty",
            toSettle: 0,
            standings: {},
          },
        },
      });
      expect(errorSpy).toHaveBeenCalled();
      errorSpy.mockRestore();
    });

    it.each([
      ["not an array", MISSING_ID],
      ["a malformed id", ["not-a-uuid"]],
      ["more than 10 ids", Array.from({ length: 11 }, () => MISSING_ID)],
    ])("rejects %s with VALIDATION", async (_, input) => {
      const result = await getGroupsOverview(testDb.db, input);
      expect(result.ok || result.error.code).toBe("VALIDATION");
    });

    it("takes 10 ids", async () => {
      const ids = Array.from({ length: 10 }, () => MISSING_ID);
      expect((await getGroupsOverview(testDb.db, ids)).ok).toBe(true);
    });
  });
});

describe("group service (database failure)", () => {
  it("getGroupsOverview leaves out every id when the db fails, and logs", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const failing = {
      group: { findUnique: () => Promise.reject(new Error("boom")) },
    } as unknown as PrismaClient;
    expect(await getGroupsOverview(failing, [MISSING_ID])).toEqual({
      ok: true,
      value: {},
    });
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  const boom = () => Promise.reject(new Error("boom: disk I/O error"));
  // renameGroup and deleteGroup run in a transaction, so $transaction must fail too.
  const failingDb = {
    $transaction: boom,
    group: {
      create: boom,
      findUnique: boom,
      findMany: boom,
      update: boom,
      deleteMany: boom,
    },
    activity: { deleteMany: boom },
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
      "createGroup",
      () => createGroup(failingDb, { name: "Trip", currency: "MMK" }),
    ],
    ["getGroup", () => getGroup(failingDb, MISSING_ID)],
    [
      "renameGroup",
      () => renameGroup(failingDb, { groupId: MISSING_ID, name: "Bagan" }),
    ],
    ["deleteGroup", () => deleteGroup(failingDb, { groupId: MISSING_ID })],
    ["getGroupsUpdatedAt", () => getGroupsUpdatedAt(failingDb, [MISSING_ID])],
  ])(
    "%s returns a generic UNEXPECTED error and logs the details",
    async (_, call) => {
      const result = await call();

      expect(result).toEqual({
        ok: false,
        error: { code: "UNEXPECTED", message: UNEXPECTED_MESSAGE },
      });
      expect(JSON.stringify(result)).not.toContain("boom");
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining("[group]"),
        expect.any(Error),
      );
    },
  );
});
