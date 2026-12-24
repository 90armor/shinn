import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import { createTestDb, type TestDb } from "@/server/testDb";
import { ACTIVITY_LIST_LIMIT } from "./activityView";
import {
  activityRow,
  listActivity,
  listOlderActivity,
  recordActivity,
} from "./service";

const MISSING_ID = "3f2b8c1e-9a4d-4e2f-8b6a-1c2d3e4f5a6b";
const UNEXPECTED_MESSAGE = "Something went wrong. Please try again.";

describe("activity service (temp SQLite with migrations applied)", () => {
  let testDb: TestDb;
  let groupA: string;
  let groupB: string;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    testDb = createTestDb();
    groupA = (
      await testDb.db.group.create({ data: { name: "A", currency: "MMK" } })
    ).id;
    groupB = (
      await testDb.db.group.create({ data: { name: "B", currency: "USD" } })
    ).id;
  });

  afterEach(async () => {
    errorSpy.mockRestore();
    await testDb.cleanup();
  });

  /** Inserts a raw row at a fixed time, so order is not left to the clock. */
  async function insert(
    groupId: string,
    createdAt: string,
    kind: string,
    data: string,
  ) {
    return (
      await testDb.db.activity.create({
        data: { groupId, kind, data, createdAt: new Date(createdAt) },
        select: { id: true },
      })
    ).id;
  }

  describe("activityRow", () => {
    it("stores kind and the data as JSON", () => {
      expect(
        activityRow({
          kind: "expense.added",
          data: {
            description: null,
            amount: "1234",
            payer: "Aung",
            participantCount: 2,
          },
        }),
      ).toEqual({
        kind: "expense.added",
        data: '{"description":null,"amount":"1234","payer":"Aung","participantCount":2}',
      });
    });
  });

  describe("activityRow guard", () => {
    it("throws on an entry that breaks the schema (a programmer bug), so the caller's transaction rolls back", () => {
      expect(() =>
        activityRow({
          kind: "expense.added",
          data: {
            description: null,
            amount: "-5",
            payer: "Aung",
            participantCount: 0,
          },
        }),
      ).toThrow();
    });

    it("a broken entry rolls back the whole change", async () => {
      await expect(
        testDb.db.$transaction(async (tx) => {
          await tx.member.create({
            data: { groupId: groupA, name: "Aung", nameKey: "aung" },
          });
          await recordActivity(tx, groupA, {
            kind: "member.added",
            data: { name: 42 as unknown as string },
          });
        }),
      ).rejects.toThrow();
      expect(await testDb.db.member.count()).toBe(0);
      expect(await testDb.db.activity.count()).toBe(0);
    });
  });

  describe("recordActivity + listActivity", () => {
    it("writes an entry inside a transaction that listActivity reads back", async () => {
      await testDb.db.$transaction(async (tx) => {
        await recordActivity(tx, groupA, {
          kind: "member.added",
          data: { name: "အောင်အောင်" },
        });
      });

      expect(await listActivity(testDb.db, groupA)).toEqual({
        ok: true,
        value: {
          activities: [
            {
              id: expect.stringMatching(
                /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
              ),
              createdAt: expect.any(Date),
              entry: { kind: "member.added", data: { name: "အောင်အောင်" } },
            },
          ],
          hasOlder: false,
        },
      });
    });

    it("rolls back with the transaction", async () => {
      await expect(
        testDb.db.$transaction(async (tx) => {
          await recordActivity(tx, groupA, {
            kind: "member.added",
            data: { name: "Aung" },
          });
          throw new Error("later step failed");
        }),
      ).rejects.toThrow("later step failed");
      expect(await testDb.db.activity.count()).toBe(0);
    });
  });

  describe("listActivity", () => {
    it("lists newest first, only this group's entries", async () => {
      const old = await insert(
        groupA,
        "2026-11-01T00:00:00Z",
        "member.added",
        '{"name":"Aung"}',
      );
      const recent = await insert(
        groupA,
        "2026-11-02T00:00:00Z",
        "member.removed",
        '{"name":"Aung"}',
      );
      await insert(
        groupB,
        "2026-11-03T00:00:00Z",
        "member.added",
        '{"name":"Bo"}',
      );

      const result = await listActivity(testDb.db, groupA);
      expect(result.ok && result.value.activities.map((a) => a.id)).toEqual([
        recent,
        old,
      ]);
    });

    it(`returns at most ${ACTIVITY_LIST_LIMIT} entries, the newest`, async () => {
      for (let i = 0; i < ACTIVITY_LIST_LIMIT + 1; i++) {
        const day = String(i + 1).padStart(2, "0");
        await insert(
          groupA,
          `2026-10-${day}T00:00:00Z`,
          "member.added",
          `{"name":"M${i}"}`,
        );
      }

      const result = await listActivity(testDb.db, groupA);
      const names = result.ok
        ? result.value.activities.map(
            (a) => a.entry?.kind === "member.added" && a.entry.data.name,
          )
        : [];
      expect(names).toHaveLength(ACTIVITY_LIST_LIMIT);
      expect(names[0]).toBe(`M${ACTIVITY_LIST_LIMIT}`);
      expect(names).not.toContain("M0");
    });

    it("returns an empty list for a group with no activity or no such group", async () => {
      expect(await listActivity(testDb.db, groupA)).toEqual({
        ok: true,
        value: { activities: [], hasOlder: false },
      });
      expect(await listActivity(testDb.db, MISSING_ID)).toEqual({
        ok: true,
        value: { activities: [], hasOlder: false },
      });
    });

    it.each([
      ["unknown kind", "group.archived", '{"name":"X"}'],
      ["bad JSON", "member.added", "{not json"],
      ["wrong data shape", "member.added", '{"title":"X"}'],
      [
        "non-numeric amount",
        "payment.recorded",
        '{"from":"A","to":"B","amount":"1.5"}',
      ],
    ])(
      "gives a row with %s entry null and logs it, keeping the others",
      async (_, kind, data) => {
        const bad = await insert(groupA, "2026-11-02T00:00:00Z", kind, data);
        const good = await insert(
          groupA,
          "2026-11-01T00:00:00Z",
          "member.added",
          '{"name":"Aung"}',
        );

        const result = await listActivity(testDb.db, groupA);
        expect(
          result.ok && result.value.activities.map((a) => [a.id, a.entry]),
        ).toEqual([
          [bad, null],
          [good, { kind: "member.added", data: { name: "Aung" } }],
        ]);
        expect(errorSpy).toHaveBeenCalledWith(
          expect.stringContaining(`[activity] unreadable row ${bad}`),
          expect.anything(),
        );
      },
    );

    it.each([["not-a-uuid"], [""], [42], [undefined]])(
      "rejects malformed group id %j with VALIDATION",
      async (input) => {
        const result = await listActivity(testDb.db, input);
        expect(!result.ok && result.error.code).toBe("VALIDATION");
      },
    );
  });

  describe("listOlderActivity", () => {
    /** `count` entries in groupA, one a minute, each beside one of groupB's. */
    async function fill(count: number, sameTime = false) {
      const ids: string[] = [];
      for (let i = 0; i < count; i++) {
        const minute = String(sameTime ? 0 : i).padStart(2, "0");
        const at = `2026-11-01T00:${minute}:00Z`;
        ids.push(await insert(groupA, at, "member.added", '{"name":"Aung"}'));
        await insert(groupB, at, "member.added", '{"name":"Bo"}');
      }
      return ids;
    }

    /** Every page of groupA, as pressing Show older until it goes. */
    async function allPages() {
      const pages: string[][] = [];
      let result = await listActivity(testDb.db, groupA);
      for (;;) {
        if (!result.ok) throw new Error("expected ok");
        const ids = result.value.activities.map((a) => a.id);
        pages.push(ids);
        if (!result.value.hasOlder) return pages;
        result = await listOlderActivity(testDb.db, {
          groupId: groupA,
          beforeId: ids.at(-1),
        });
      }
    }

    it("pages through every entry of this group once, newest first", async () => {
      const ids = await fill(2 * ACTIVITY_LIST_LIMIT + 1);
      const pages = await allPages();
      expect(pages.map((page) => page.length)).toEqual([
        ACTIVITY_LIST_LIMIT,
        ACTIVITY_LIST_LIMIT,
        1,
      ]);
      expect(pages.flat()).toEqual(ids.reverse());
    });

    it("says there is nothing older when the last page is exactly full", async () => {
      await fill(2 * ACTIVITY_LIST_LIMIT);
      expect((await allPages()).map((page) => page.length)).toEqual([
        ACTIVITY_LIST_LIMIT,
        ACTIVITY_LIST_LIMIT,
      ]);
    });

    it("neither skips nor repeats entries written at the same time", async () => {
      const ids = await fill(ACTIVITY_LIST_LIMIT + 5, true);
      const shown = (await allPages()).flat();
      expect(shown).toHaveLength(ids.length);
      expect(new Set(shown)).toEqual(new Set(ids));
    });

    it("another group's entry is the same NOT_FOUND as a missing one", async () => {
      await fill(1);
      const other = await insert(
        groupB,
        "2026-11-02T00:00:00Z",
        "member.added",
        '{"name":"Bo"}',
      );
      const missing = await listOlderActivity(testDb.db, {
        groupId: groupA,
        beforeId: MISSING_ID,
      });
      expect(!missing.ok && missing.error.code).toBe("NOT_FOUND");
      expect(
        await listOlderActivity(testDb.db, {
          groupId: groupA,
          beforeId: other,
        }),
      ).toEqual(missing);
    });

    it.each([
      [{ groupId: "x", beforeId: MISSING_ID }],
      [{ groupId: MISSING_ID, beforeId: 1 }],
      [undefined],
    ])("rejects malformed input %j with VALIDATION", async (input) => {
      const result = await listOlderActivity(testDb.db, input);
      expect(!result.ok && result.error.code).toBe("VALIDATION");
    });
  });
});

describe("activity service (database failure)", () => {
  const failingDb = {
    activity: {
      findMany: () => Promise.reject(new Error("boom: disk I/O error")),
      findFirst: () => Promise.reject(new Error("boom: disk I/O error")),
    },
  } as unknown as PrismaClient;

  it.each([
    ["listActivity", () => listActivity(failingDb, MISSING_ID)],
    [
      "listOlderActivity",
      () =>
        listOlderActivity(failingDb, {
          groupId: MISSING_ID,
          beforeId: MISSING_ID,
        }),
    ],
  ])(
    "%s returns a generic UNEXPECTED error and logs the details",
    async (_, run) => {
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
      const result = await run();

      expect(result).toEqual({
        ok: false,
        error: { code: "UNEXPECTED", message: UNEXPECTED_MESSAGE },
      });
      expect(JSON.stringify(result)).not.toContain("boom");
      expect(errorSpy).toHaveBeenCalledWith(
        expect.stringContaining("[activity]"),
        expect.any(Error),
      );
      errorSpy.mockRestore();
    },
  );
});
