import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { listActivity } from "@/features/activity/service";
import { removeMember } from "@/features/member/service";
import type { PrismaClient } from "@/generated/prisma/client";
import { AMOUNT_MAX_MINOR_UNITS } from "@/lib/limits";
import { createTestDb, type TestDb } from "@/server/testDb";
import { addSettlement, deleteSettlement, listSettlements } from "./service";

/** Valid-looking UUID v4s that are never inserted. */
const MISSING_ID = "3f2b8c1e-9a4d-4e2f-8b6a-1c2d3e4f5a6b";
const MISSING_ID_2 = "8d1e2f3a-4b5c-4d6e-9f70-a1b2c3d4e5f6";
const UNEXPECTED_MESSAGE = "Something went wrong. Please try again.";
const NOT_A_MEMBER = "Choose a member of this group";

describe("settlement service (temp SQLite with migrations applied)", () => {
  let testDb: TestDb;
  let groupA: string;
  let groupB: string;
  let aung: { id: string; name: string };
  let mya: { id: string; name: string };
  let inB: { id: string; name: string };
  let errorSpy: ReturnType<typeof vi.spyOn>;

  async function member(groupId: string, name: string) {
    return testDb.db.member.create({
      data: { groupId, name, nameKey: name.toLowerCase() },
      select: { id: true, name: true },
    });
  }

  const count = () => testDb.db.settlement.count();

  beforeEach(async () => {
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
    inB = await member(groupB, "Bo");
  });

  afterEach(async () => {
    errorSpy.mockRestore();
    await testDb.cleanup();
  });

  /** Mya pays Aung 631,192.00 USD unless overridden. */
  function input(overrides: Record<string, unknown> = {}) {
    return {
      groupId: groupA,
      fromId: mya.id,
      toId: aung.id,
      amount: "631192.00",
      lastPaymentId: "",
      ...overrides,
    };
  }

  function validation(fields: Record<string, string>) {
    return {
      ok: false,
      error: { code: "VALIDATION", message: "Invalid input", fields },
    };
  }

  describe("addSettlement", () => {
    it("adds a settlement that listSettlements reads back", async () => {
      const added = await addSettlement(testDb.db, input());

      expect(added).toEqual({ ok: true, value: { id: expect.any(String) } });
      if (!added.ok) return;
      expect(await listSettlements(testDb.db, groupA)).toEqual({
        ok: true,
        value: [
          {
            id: added.value.id,
            fromId: mya.id,
            toId: aung.id,
            amount: { amount: 63119200n, currency: "USD" },
            createdAt: expect.any(Date),
          },
        ],
      });
    });

    it("stores the amount as bigint minor units (grouped input too, and the cap)", async () => {
      const first = await recorded({ amount: "631,192.00" });
      await recorded({ amount: "9,999,999,999.99", lastPaymentId: first });

      const rows = await testDb.db.settlement.findMany({
        orderBy: { amount: "asc" },
      });
      expect(rows.map((row) => row.amount)).toEqual([
        63119200n,
        AMOUNT_MAX_MINOR_UNITS,
      ]);
      expect(rows.every((row) => row.groupId === groupA)).toBe(true);
    });

    it("gives the new row a UUID v4 id", async () => {
      const added = await addSettlement(testDb.db, input());
      expect(added.ok && added.value.id).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
    });

    it("uses the group's currency", async () => {
      const bob = await member(groupB, "Bob");
      await addSettlement(testDb.db, {
        groupId: groupB,
        fromId: inB.id,
        toId: bob.id,
        amount: "10",
        lastPaymentId: "",
      });

      const list = await listSettlements(testDb.db, groupB);
      // Group B is MMK: whole units, so "10" is 10 kyat, not 1000 minor units.
      expect(list.ok && list.value.map((s) => s.amount)).toEqual([
        { amount: 10n, currency: "MMK" },
      ]);
    });

    it("rejects a member paying themselves and inserts nothing", async () => {
      expect(await addSettlement(testDb.db, input({ toId: mya.id }))).toEqual(
        validation({ toId: "A member can't pay themselves" }),
      );
      expect(await count()).toBe(0);
    });

    it.each([
      ["0", "Amount must be more than 0"],
      ["10,000,000,000.00", "Amount must be at most 9,999,999,999.99"],
      ["-1", "Amount cannot be negative"],
    ])("rejects amount %j and inserts nothing", async (amount, message) => {
      expect(await addSettlement(testDb.db, input({ amount }))).toEqual(
        validation({ amount: message }),
      );
      expect(await count()).toBe(0);
    });

    // Security: ids come from hidden form fields and are untrusted.
    it("rejects a payer from another group and inserts nothing", async () => {
      expect(await addSettlement(testDb.db, input({ fromId: inB.id }))).toEqual(
        validation({ fromId: NOT_A_MEMBER }),
      );
      expect(await count()).toBe(0);
    });

    it("rejects a receiver from another group and inserts nothing", async () => {
      expect(await addSettlement(testDb.db, input({ toId: inB.id }))).toEqual(
        validation({ toId: NOT_A_MEMBER }),
      );
      expect(await count()).toBe(0);
    });

    it("rejects ids that are not members anywhere", async () => {
      expect(
        await addSettlement(
          testDb.db,
          input({ fromId: MISSING_ID, toId: MISSING_ID_2 }),
        ),
      ).toEqual(validation({ fromId: NOT_A_MEMBER, toId: NOT_A_MEMBER }));
      expect(await count()).toBe(0);
    });

    it("returns NOT_FOUND for an unknown group and inserts nothing", async () => {
      expect(
        await addSettlement(testDb.db, input({ groupId: MISSING_ID })),
      ).toEqual({
        ok: false,
        error: { code: "NOT_FOUND", message: "Group not found" },
      });
      expect(await count()).toBe(0);
    });

    it("returns VALIDATION for a malformed group id", async () => {
      expect(
        await addSettlement(testDb.db, input({ groupId: "nope" })),
      ).toEqual(validation({ groupId: "Invalid ID" }));
    });

    it("returns VALIDATION for a malformed member id", async () => {
      expect(await addSettlement(testDb.db, input({ fromId: "nope" }))).toEqual(
        validation({ fromId: "Choose who paid" }),
      );
      expect(await count()).toBe(0);
    });

    it("records part of a line, and refuses more than the line with nothing inserted", async () => {
      const line = { lineAmount: "55.16" };
      expect(
        await addSettlement(testDb.db, input({ ...line, amount: "55.17" })),
      ).toEqual(validation({ amount: "Enter 55.16 USD or less" }));
      expect(await count()).toBe(0);
      expect(await testDb.db.activity.count()).toBe(0);

      const part = await recorded({ ...line, amount: "30" });
      const rows = await testDb.db.settlement.findMany();
      expect(rows.map(({ id, amount }) => [id, amount])).toEqual([
        [part, 3000n],
      ]);
    });

    it("returns every field error at once and inserts nothing", async () => {
      const result = await addSettlement(
        testDb.db,
        input({ fromId: "", toId: "x", amount: "" }),
      );
      expect(
        !result.ok && Object.keys(result.error.fields ?? {}).sort(),
      ).toEqual(["amount", "fromId", "toId"]);
      expect(await count()).toBe(0);
    });

    it("returns UNEXPECTED (logged) when the stored currency is not supported", async () => {
      await testDb.db.group.update({
        where: { id: groupA },
        data: { currency: "XXX" },
      });

      expect(await addSettlement(testDb.db, input())).toEqual({
        ok: false,
        error: { code: "UNEXPECTED", message: UNEXPECTED_MESSAGE },
      });
      expect(await count()).toBe(0);
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining("[settlement]"),
        expect.any(Error),
      );
    });
  });

  describe("listSettlements", () => {
    it("lists newest first and only this group's settlements", async () => {
      // Rows inserted directly with explicit times (same-millisecond inserts
      // would tie), so this tests the read on its own.
      const bob = await member(groupB, "Bob");
      const row = (
        groupId: string,
        fromId: string,
        toId: string,
        amount: bigint,
        createdAt: string,
      ) =>
        testDb.db.settlement.create({
          data: {
            groupId,
            fromId,
            toId,
            amount,
            createdAt: new Date(createdAt),
          },
        });
      await row(groupA, mya.id, aung.id, 100n, "2026-01-01T00:00:00Z");
      await row(groupA, aung.id, mya.id, 200n, "2026-01-02T00:00:00Z");
      await row(groupB, inB.id, bob.id, 500n, "2026-01-03T00:00:00Z");

      expect(await listSettlements(testDb.db, groupA)).toEqual({
        ok: true,
        value: [
          {
            id: expect.any(String),
            fromId: aung.id,
            toId: mya.id,
            amount: { amount: 200n, currency: "USD" },
            createdAt: new Date("2026-01-02T00:00:00Z"),
          },
          {
            id: expect.any(String),
            fromId: mya.id,
            toId: aung.id,
            amount: { amount: 100n, currency: "USD" },
            createdAt: new Date("2026-01-01T00:00:00Z"),
          },
        ],
      });
    });

    // createdAt is shaped in on purpose (the Payments list shows when);
    // groupId and the raw row still are not.
    it("returns shaped settlements only (no groupId)", async () => {
      await addSettlement(testDb.db, input());
      const list = await listSettlements(testDb.db, groupA);
      expect(list.ok && list.value.map((s) => Object.keys(s).sort())).toEqual([
        ["amount", "createdAt", "fromId", "id", "toId"],
      ]);
    });

    it("returns an empty list for a group with no settlements", async () => {
      expect(await listSettlements(testDb.db, groupA)).toEqual({
        ok: true,
        value: [],
      });
    });

    it("returns VALIDATION for a malformed id", async () => {
      expect(await listSettlements(testDb.db, "nope")).toEqual(
        validation({ _root: "Invalid ID" }),
      );
    });

    it("returns UNEXPECTED (logged) when the stored currency is not supported", async () => {
      await addSettlement(testDb.db, input());
      await testDb.db.group.update({
        where: { id: groupA },
        data: { currency: "XXX" },
      });

      expect(await listSettlements(testDb.db, groupA)).toEqual({
        ok: false,
        error: { code: "UNEXPECTED", message: UNEXPECTED_MESSAGE },
      });
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining("[settlement]"),
        expect.any(Error),
      );
    });
  });

  /** Records the default payment (or with overrides) and returns its id. */
  async function recorded(overrides: Record<string, unknown> = {}) {
    const result = await addSettlement(testDb.db, input(overrides));
    if (!result.ok) throw new Error(`expected ok, got ${result.error.code}`);
    return result.value.id;
  }

  async function ids(groupId = groupA) {
    const result = await listSettlements(testDb.db, groupId);
    if (!result.ok) throw new Error(`expected ok, got ${result.error.code}`);
    return result.value.map((s) => s.id);
  }

  // The page a payment is marked from may be old: someone else may have marked
  // the same line since it loaded. `lastPaymentId` is the newest payment from
  // the same payer to the same receiver that the page knew about.
  describe("addSettlement from a page that may be old", () => {
    const CONFLICT = {
      ok: false,
      error: {
        code: "CONFLICT",
        message: "A payment between these two was already recorded or undone",
      },
    };

    /** Same-millisecond inserts tie, so these rows get explicit times. */
    async function paidAt(iso: string, fromId = mya.id, toId = aung.id) {
      const row = await testDb.db.settlement.create({
        data: {
          groupId: groupA,
          fromId,
          toId,
          amount: 500n,
          createdAt: new Date(iso),
        },
        select: { id: true },
      });
      return row.id;
    }

    it("refuses the same payment from a page that has not seen the first", async () => {
      await recorded();

      expect(await addSettlement(testDb.db, input())).toEqual(CONFLICT);
      expect(await count()).toBe(1);
      expect(await testDb.db.activity.count()).toBe(1);
    });

    it("records it once when two people mark it at the same moment", async () => {
      const results = await Promise.all([
        addSettlement(testDb.db, input()),
        addSettlement(testDb.db, input()),
      ]);

      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(results).toContainEqual(CONFLICT);
      expect(await count()).toBe(1);
      expect(await testDb.db.activity.count()).toBe(1);
    });

    it("records a second real payment from a page that has seen the first", async () => {
      const first = await recorded();
      await recorded({ lastPaymentId: first });
      expect(await count()).toBe(2);
    });

    it("compares with the newest payment between the two, not an older one", async () => {
      const older = await paidAt("2026-12-01T00:00:00Z");
      const newer = await paidAt("2026-12-02T00:00:00Z");

      expect(
        await addSettlement(testDb.db, input({ lastPaymentId: older })),
      ).toEqual(CONFLICT);
      await recorded({ lastPaymentId: newer });
      expect(await count()).toBe(3);
    });

    it("ignores payments of other pairs and the opposite direction", async () => {
      const chit = await member(groupA, "Chit");
      await paidAt("2026-12-01T00:00:00Z", chit.id, aung.id);
      await paidAt("2026-12-02T00:00:00Z", mya.id, chit.id);
      await paidAt("2026-12-03T00:00:00Z", aung.id, mya.id);

      await recorded();
      expect(await count()).toBe(4);
    });

    it("refuses when the only payment the page had seen was undone", async () => {
      const undone = await recorded();
      await deleteSettlement(testDb.db, {
        groupId: groupA,
        settlementId: undone,
      });

      expect(
        await addSettlement(testDb.db, input({ lastPaymentId: undone })),
      ).toEqual(CONFLICT);
      expect(await count()).toBe(0);

      // The refreshed page knows of no payment, and can record it.
      await recorded();
      expect(await count()).toBe(1);
    });

    it("refuses when the seen payment was undone and an older one is left", async () => {
      await paidAt("2026-12-01T00:00:00Z");
      const undone = await paidAt("2026-12-02T00:00:00Z");
      await deleteSettlement(testDb.db, {
        groupId: groupA,
        settlementId: undone,
      });

      expect(
        await addSettlement(testDb.db, input({ lastPaymentId: undone })),
      ).toEqual(CONFLICT);
      expect(await count()).toBe(1);
    });

    it.each([["nope"], [undefined]])(
      "returns VALIDATION for lastPaymentId %j and inserts nothing",
      async (lastPaymentId) => {
        expect(
          await addSettlement(testDb.db, input({ lastPaymentId })),
        ).toEqual(validation({ lastPaymentId: "Invalid ID" }));
        expect(await count()).toBe(0);
      },
    );
  });

  const PAYMENT_NOT_FOUND = {
    ok: false,
    error: { code: "NOT_FOUND", message: "Payment not found" },
  };

  describe("deleteSettlement", () => {
    it("deletes the payment and leaves the others", async () => {
      const undone = await recorded();
      const kept = await recorded({ amount: "5", lastPaymentId: undone });

      expect(
        await deleteSettlement(testDb.db, {
          groupId: groupA,
          settlementId: undone,
        }),
      ).toEqual({ ok: true, value: { id: undone } });
      expect(await ids()).toEqual([kept]);
    });

    // Security: no existence leak. Group A + a payment of group B must look
    // exactly like a payment id that exists nowhere, and B's row is kept.
    it("gives a payment of another group the same NOT_FOUND as a missing one", async () => {
      const bob = await member(groupB, "Bob");
      const inGroupB = await recorded({
        groupId: groupB,
        fromId: inB.id,
        toId: bob.id,
        amount: "10",
      });

      const otherGroup = await deleteSettlement(testDb.db, {
        groupId: groupA,
        settlementId: inGroupB,
      });
      const missing = await deleteSettlement(testDb.db, {
        groupId: groupA,
        settlementId: MISSING_ID,
      });

      expect(otherGroup).toEqual(missing);
      expect(otherGroup).toEqual(PAYMENT_NOT_FOUND);
      expect(await ids(groupB)).toEqual([inGroupB]);
    });

    it("lets a member whose only record was this payment be removed again", async () => {
      const id = await recorded();
      const blocked = await removeMember(testDb.db, {
        groupId: groupA,
        memberId: mya.id,
      });
      expect(!blocked.ok && blocked.error.code).toBe("CONFLICT");

      await deleteSettlement(testDb.db, { groupId: groupA, settlementId: id });
      expect(
        await removeMember(testDb.db, { groupId: groupA, memberId: mya.id }),
      ).toEqual({ ok: true, value: { id: mya.id } });
    });

    it.each([
      [{ groupId: "x", settlementId: MISSING_ID }],
      [{ settlementId: MISSING_ID }],
      [{ groupId: MISSING_ID, settlementId: "x" }],
    ])("rejects malformed input %j with VALIDATION", async (bad) => {
      const id = await recorded();
      const result = await deleteSettlement(testDb.db, bad);
      expect(!result.ok && result.error.code).toBe("VALIDATION");
      expect(await ids()).toEqual([id]);
    });
  });

  describe("activity log", () => {
    async function entries(groupId: string) {
      const result = await listActivity(testDb.db, groupId);
      return result.ok
        ? result.value.activities.map((activity) => activity.entry)
        : [];
    }

    it("addSettlement records payment.recorded with names and amount", async () => {
      await addSettlement(testDb.db, input());
      expect(await entries(groupA)).toEqual([
        {
          kind: "payment.recorded",
          data: { from: "Mya", to: "Aung", amount: "63119200" },
        },
      ]);
    });

    it("records nothing when addSettlement is rejected", async () => {
      await addSettlement(testDb.db, input({ toId: mya.id })); // same member
      await addSettlement(testDb.db, input({ fromId: inB.id })); // other group
      await addSettlement(testDb.db, input({ groupId: MISSING_ID })); // NOT_FOUND
      expect(await testDb.db.activity.count()).toBe(0);
    });

    it("deleteSettlement records payment.undone with names and amount", async () => {
      const id = await recorded();
      await deleteSettlement(testDb.db, { groupId: groupA, settlementId: id });

      expect(await entries(groupA)).toContainEqual({
        kind: "payment.undone",
        data: { from: "Mya", to: "Aung", amount: "63119200" },
      });
    });

    it("records nothing when deleteSettlement is rejected", async () => {
      await recorded();
      const before = await testDb.db.activity.count();

      await deleteSettlement(testDb.db, {
        groupId: groupA,
        settlementId: MISSING_ID,
      });
      await deleteSettlement(testDb.db, { groupId: groupA, settlementId: "x" });

      expect(await testDb.db.activity.count()).toBe(before);
    });
  });
});

describe("settlement service (database failure)", () => {
  const boom = () => Promise.reject(new Error("boom: disk I/O error"));
  const failingDb = {
    $transaction: boom,
    settlement: { findMany: boom },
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
      "addSettlement",
      () =>
        addSettlement(failingDb, {
          groupId: MISSING_ID,
          fromId: MISSING_ID_2,
          toId: MISSING_ID,
          amount: "1",
        }),
    ],
    ["listSettlements", () => listSettlements(failingDb, MISSING_ID)],
    [
      "deleteSettlement",
      () =>
        deleteSettlement(failingDb, {
          groupId: MISSING_ID,
          settlementId: MISSING_ID_2,
        }),
    ],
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
        expect.stringContaining("[settlement]"),
        expect.any(Error),
      );
    },
  );
});

// The row can be gone between the scoped read and the scoped delete (another
// request undid it first). The delete is counted, so that is NOT_FOUND with
// no activity entry, never a success for a delete that did not happen.
describe("deleteSettlement (row gone between read and delete)", () => {
  it("returns NOT_FOUND and writes no activity entry", async () => {
    const activityCreate = vi.fn();
    const fake: Record<string, unknown> = {
      settlement: {
        findFirst: () =>
          Promise.resolve({
            amount: 100n,
            from: { name: "Mya" },
            to: { name: "Aung" },
          }),
        deleteMany: () => Promise.resolve({ count: 0 }),
      },
      activity: { create: activityCreate },
    };
    fake.$transaction = (fn: (tx: unknown) => unknown) => fn(fake);

    expect(
      await deleteSettlement(fake as unknown as PrismaClient, {
        groupId: MISSING_ID,
        settlementId: MISSING_ID_2,
      }),
    ).toEqual({
      ok: false,
      error: { code: "NOT_FOUND", message: "Payment not found" },
    });
    expect(activityCreate).not.toHaveBeenCalled();
  });
});
