import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RECENT_GROUPS_MAX } from "@/features/group/recentGroups";
import {
  createGroup,
  deleteGroup,
  renameGroup,
  restoreGroup,
} from "@/features/group/service";
import { addMember, removeMember } from "@/features/member/service";
import type { PrismaClient } from "@/generated/prisma/client";
import { createTestDb, type TestDb } from "@/server/testDb";
import { ACCOUNT_GROUPS_MAX } from "./schema";
import {
  addAccountGroups,
  deleteAccount,
  getAccount,
  listAccountGroups,
  setAccountGroupMe,
  signIn,
  signOut,
} from "./service";

const DAY = 24 * 60 * 60 * 1000;
const START = Date.parse("2026-12-31T05:00:00.000Z");
const MISSING_ID = "3f2b8c1e-9a4d-4e2f-8b6a-1c2d3e4f5a6b";
const UNKNOWN_TOKEN = "A".repeat(43);
const SIGNED_OUT = {
  ok: false,
  error: { code: "NOT_FOUND", message: "Not signed in" },
};
const UNEXPECTED = {
  ok: false,
  error: {
    code: "UNEXPECTED",
    message: "Something went wrong. Please try again.",
  },
};
const SU = { sub: "g-su", name: "Su Myat", email: "su@example.com" };
const AUNG = { sub: "g-aung", name: "Aung", email: "aung@example.com" };

let testDb: TestDb;
let db: PrismaClient;
let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(START);
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  testDb = createTestDb();
  db = testDb.db;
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

const tokenOf = async (profile: unknown) =>
  value(await signIn(db, profile)).token;

/** A group with one member, "Su". */
async function group(name: string) {
  const { id } = value(
    await createGroup(db, { name, currency: "MMK", members: ["Su"] }),
  );
  const { id: su } = await db.member.findFirstOrThrow({
    where: { groupId: id },
  });
  return { id, su };
}

const listed = async (token: string) =>
  value(await listAccountGroups(db, token));
const names = async (token: string) => (await listed(token)).map((g) => g.name);

describe("signIn", () => {
  it("makes the account and a 90 day session, and stores only the token's hash", async () => {
    const { token, expiresAt } = value(await signIn(db, SU));

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(expiresAt).toEqual(new Date(START + 90 * DAY));
    expect(value(await getAccount(db, token)).account).toEqual({
      name: "Su Myat",
      email: "su@example.com",
    });
    const [session] = await db.session.findMany();
    expect(session.tokenHash).toBe(
      createHash("sha256").update(token).digest("hex"),
    );
    expect(JSON.stringify(session)).not.toContain(token);
  });

  it("finds the same account by sub when the name and email changed", async () => {
    const first = await tokenOf(SU);
    const second = await tokenOf({
      ...SU,
      name: "သူ",
      email: "new@example.com",
    });

    expect(second).not.toBe(first);
    expect(await db.user.count()).toBe(1);
    // Both browsers stay signed in, and both see the new name.
    expect(value(await getAccount(db, first)).account).toEqual({
      name: "သူ",
      email: "new@example.com",
    });
  });

  it("never joins two Google accounts because the email is the same", async () => {
    await tokenOf(SU);
    await tokenOf({ ...AUNG, email: SU.email });
    expect(await db.user.count()).toBe(2);
  });

  it.each([
    [{ sub: "x", email: "x@example.com" }, "x@example.com", "x@example.com"],
    [{ sub: "x" }, "Google account", null],
    [{ sub: "x", name: "  ", email: 7 }, "Google account", null],
  ])(
    "shows something for a profile with parts missing: %j",
    async (profile, name, email) => {
      const token = await tokenOf(profile);
      expect(value(await getAccount(db, token)).account).toEqual({
        name,
        email,
      });
    },
  );

  it.each([[{}], [{ sub: "" }], [{ sub: "x".repeat(256) }], [null]])(
    "refuses a profile without a usable sub: %j",
    async (profile) => {
      expect(await signIn(db, profile)).toMatchObject({
        ok: false,
        error: { code: "VALIDATION" },
      });
      expect(await db.user.count()).toBe(0);
    },
  );

  it("clears sessions that ended, whoever they belong to", async () => {
    await tokenOf(SU);
    vi.setSystemTime(START + 90 * DAY);
    await tokenOf(AUNG);
    expect(await db.session.count()).toBe(1);
  });

  it("makes one account when two sign-ins race", async () => {
    const results = await Promise.all([signIn(db, SU), signIn(db, SU)]);
    expect(results.map((r) => r.ok)).toEqual([true, true]);
    expect(await db.user.count()).toBe(1);
  });
});

describe("getAccount", () => {
  it.each([[undefined], [""], ["short"], [UNKNOWN_TOKEN], [{ a: 1 }]])(
    "is signed out for a token that is not one: %j",
    async (token) => {
      await tokenOf(SU);
      expect(await getAccount(db, token)).toEqual(SIGNED_OUT);
    },
  );

  it("ends at the 90th day to the millisecond", async () => {
    const token = await tokenOf(SU);
    vi.setSystemTime(START + 90 * DAY);
    expect(await getAccount(db, token)).toEqual(SIGNED_OUT);
  });

  it("starts the 90 days again once a day or more has passed", async () => {
    const token = await tokenOf(SU);
    vi.setSystemTime(START + DAY - 1);
    expect(value(await getAccount(db, token)).renewedUntil).toBeNull();

    vi.setSystemTime(START + 89 * DAY);
    const until = new Date(START + 179 * DAY);
    expect(value(await getAccount(db, token)).renewedUntil).toEqual(until);
    expect((await db.session.findFirstOrThrow()).expiresAt).toEqual(until);
  });
});

describe("signOut and deleteAccount", () => {
  it("signs out this browser only", async () => {
    const phone = await tokenOf(SU);
    const laptop = await tokenOf(SU);
    expect(await signOut(db, phone)).toEqual({ ok: true, value: null });

    expect(await getAccount(db, phone)).toEqual(SIGNED_OUT);
    expect((await getAccount(db, laptop)).ok).toBe(true);
    // Again, or with no session at all, there is nothing left to do.
    expect((await signOut(db, phone)).ok).toBe(true);
    expect((await signOut(db, undefined)).ok).toBe(true);
  });

  it("deletes the account, its sessions and its list, and nothing else", async () => {
    const trip = await group("Bagan");
    const su = await tokenOf(SU);
    const suLaptop = await tokenOf(SU);
    const aung = await tokenOf(AUNG);
    value(await addAccountGroups(db, su, [{ id: trip.id }]));
    value(await addAccountGroups(db, aung, [{ id: trip.id }]));

    expect(await deleteAccount(db, su)).toEqual({ ok: true, value: null });

    expect(await getAccount(db, su)).toEqual(SIGNED_OUT);
    expect(await getAccount(db, suLaptop)).toEqual(SIGNED_OUT);
    expect(await db.user.count()).toBe(1);
    expect(await db.userGroup.count()).toBe(1);
    expect(await names(aung)).toEqual(["Bagan"]);
    expect(await db.group.count()).toBe(1);
  });

  it("deletes nothing without a session", async () => {
    await tokenOf(SU);
    expect(await deleteAccount(db, UNKNOWN_TOKEN)).toEqual(SIGNED_OUT);
    expect(await db.user.count()).toBe(1);
  });
});

describe("the account's groups", () => {
  it("keeps what is there and adds the device's groups", async () => {
    const [a, b, c] = [await group("A"), await group("B"), await group("C")];
    const token = await tokenOf(SU);
    value(await addAccountGroups(db, token, [{ id: a.id }, { id: b.id }]));
    vi.setSystemTime(START + 1000);
    value(await addAccountGroups(db, token, [{ id: b.id }, { id: c.id }]));

    // The order just sent comes first.
    expect(await names(token)).toEqual(["B", "C", "A"]);
    expect(await db.userGroup.count()).toBe(3);
  });

  it("keeps the order it was sent, for new and known groups alike", async () => {
    const token = await tokenOf(SU);
    const ids: { id: string }[] = [];
    // Eight, so ids in random order can't pass by luck.
    for (let i = 0; i < 8; i++) ids.push({ id: (await group(`G${i}`)).id });
    value(await addAccountGroups(db, token, ids.slice(0, 6)));
    ids.reverse();
    value(await addAccountGroups(db, token, ids));
    expect((await listed(token)).map(({ id }) => ({ id }))).toEqual(ids);
  });

  it("gives today's name and when the group last changed", async () => {
    const trip = await group("Trip");
    const token = await tokenOf(SU);
    value(await addAccountGroups(db, token, [{ id: trip.id }]));
    vi.setSystemTime(START + 5000);
    value(await renameGroup(db, { groupId: trip.id, name: "ပုဂံ" }));

    expect(await listed(token)).toEqual([
      { id: trip.id, name: "ပုဂံ", updatedAt: new Date(START + 5000) },
    ]);
  });

  it("shows one person's list to nobody else", async () => {
    const trip = await group("Trip");
    const su = await tokenOf(SU);
    const aung = await tokenOf(AUNG);
    value(await addAccountGroups(db, su, [{ id: trip.id, me: trip.su }]));
    expect(await listed(aung)).toEqual([]);
  });

  it("keeps who they are: a member, hidden or not answered", async () => {
    const [a, b, c] = [await group("A"), await group("B"), await group("C")];
    const token = await tokenOf(SU);
    value(
      await addAccountGroups(db, token, [
        { id: a.id, me: a.su },
        { id: b.id, me: null },
        { id: c.id },
      ]),
    );
    const me = Object.fromEntries(
      (await listed(token)).map((g) => [g.name, "me" in g ? g.me : "none"]),
    );
    expect(me).toEqual({ A: a.su, B: null, C: "none" });
  });

  it("fills in a missing answer, and never replaces one", async () => {
    const [a, b] = [await group("A"), await group("B")];
    const token = await tokenOf(SU);
    value(
      await addAccountGroups(db, token, [{ id: a.id }, { id: b.id, me: b.su }]),
    );
    value(
      await addAccountGroups(db, token, [
        { id: a.id, me: a.su },
        { id: b.id, me: null },
      ]),
    );
    const me = Object.fromEntries(
      (await listed(token)).map((g) => [g.id, g.me]),
    );
    expect(me).toEqual({ [a.id]: a.su, [b.id]: b.su });
  });

  it("replaces an answer, hides the question and takes it back", async () => {
    const token = await tokenOf(SU);
    const bagan = await group("Bagan");
    const { id: aung } = value(
      await addMember(db, { groupId: bagan.id, name: "Aung" }),
    );
    await addAccountGroups(db, token, [{ id: bagan.id, me: bagan.su }]);

    for (const me of [aung, null, undefined, bagan.su]) {
      const saved = await setAccountGroupMe(db, token, {
        groupId: bagan.id,
        me,
      });
      expect(saved).toEqual({ ok: true, value: null });
      expect((await listed(token))[0].me).toBe(me);
    }
  });

  it("saves no answer for another group's member, a group not listed or another account", async () => {
    const su = await tokenOf(SU);
    const aung = await tokenOf(AUNG);
    const bagan = await group("Bagan");
    const office = await group("Office");
    await addAccountGroups(db, su, [{ id: bagan.id, me: bagan.su }]);
    const save = (token: string, groupId: string, me: string) =>
      setAccountGroupMe(db, token, { groupId, me });

    const noMember = await save(su, bagan.id, MISSING_ID);
    expect(noMember).toMatchObject({ error: { code: "NOT_FOUND" } });
    expect(await save(su, bagan.id, office.su)).toEqual(noMember);
    const notListed = await save(su, office.id, office.su);
    expect(notListed).toMatchObject({ error: { code: "NOT_FOUND" } });
    expect(await save(aung, bagan.id, bagan.su)).toEqual(notListed);
    expect(await save(UNKNOWN_TOKEN, bagan.id, bagan.su)).toEqual(SIGNED_OUT);
    expect(await save(su, "nope", bagan.su)).toMatchObject({
      error: { code: "VALIDATION" },
    });
    expect((await listed(su)).map((g) => [g.id, g.me])).toEqual([
      [bagan.id, bagan.su],
    ]);
    expect(await listed(aung)).toEqual([]);
  });

  it("does not take a member of another group for an answer", async () => {
    const [a, b] = [await group("A"), await group("B")];
    const token = await tokenOf(SU);
    value(
      await addAccountGroups(db, token, [{ id: a.id, me: b.su }, { id: b.id }]),
    );
    for (const row of await listed(token)) expect(row).not.toHaveProperty("me");
  });

  it("asks again when the member they were is removed", async () => {
    const a = await group("A");
    const token = await tokenOf(SU);
    value(await addAccountGroups(db, token, [{ id: a.id, me: a.su }]));
    value(await removeMember(db, { groupId: a.id, memberId: a.su }));
    expect((await listed(token))[0]).not.toHaveProperty("me");

    value(await addMember(db, { groupId: a.id, name: "Su" }));
    const { id: again } = await db.member.findFirstOrThrow();
    value(await addAccountGroups(db, token, [{ id: a.id, me: again }]));
    expect((await listed(token))[0].me).toBe(again);
  });

  it("leaves out a group that never existed and a repeated one", async () => {
    const a = await group("A");
    const token = await tokenOf(SU);
    value(
      await addAccountGroups(db, token, [
        { id: MISSING_ID },
        { id: a.id },
        { id: a.id.toUpperCase() },
      ]),
    );
    expect(await db.userGroup.count()).toBe(1);
  });

  it("hides a deleted group, and shows it again once restored", async () => {
    const a = await group("A");
    const token = await tokenOf(SU);
    value(await addAccountGroups(db, token, [{ id: a.id, me: a.su }]));
    value(await deleteGroup(db, { groupId: a.id }));
    expect(await listed(token)).toEqual([]);

    value(await restoreGroup(db, { groupId: a.id }));
    expect(await listed(token)).toMatchObject([{ id: a.id, me: a.su }]);
  });

  it("forgets a group that is gone for good", async () => {
    const [a, b] = [await group("A"), await group("B")];
    const token = await tokenOf(SU);
    value(await addAccountGroups(db, token, [{ id: a.id }]));
    value(await deleteGroup(db, { groupId: a.id }));
    vi.setSystemTime(START + 7 * DAY);
    // Any later delete, restore or group page removes old copies.
    value(await deleteGroup(db, { groupId: b.id }));

    expect(await listed(token)).toEqual([]);
    expect(await db.userGroup.count()).toBe(0);
  });

  it(`keeps the ${ACCOUNT_GROUPS_MAX} opened last`, async () => {
    const token = await tokenOf(SU);
    const { id: userId } = await db.user.findFirstOrThrow();
    const groups = await db.group.createManyAndReturn({
      data: Array.from({ length: ACCOUNT_GROUPS_MAX }, (_, i) => ({
        name: `G${i}`,
        currency: "MMK",
      })),
    });
    await db.userGroup.createMany({
      data: groups.map(({ id }, i) => ({
        userId,
        groupId: id,
        openedAt: new Date(START - (i + 1) * 1000),
      })),
    });
    const [a, b] = [await group("A"), await group("B")];
    value(await addAccountGroups(db, token, [{ id: a.id }, { id: b.id }]));

    const now = await names(token);
    expect(now).toHaveLength(ACCOUNT_GROUPS_MAX);
    expect(now).toEqual(expect.arrayContaining(["A", "B", "G0", "G497"]));
    expect(now).not.toContain("G498");
    expect(now).not.toContain("G499");
  });

  it("refuses a list that is not one, and saves nothing", async () => {
    const a = await group("A");
    const token = await tokenOf(SU);
    const tooMany = Array.from({ length: RECENT_GROUPS_MAX + 1 }, () => ({
      id: a.id,
    }));
    for (const bad of [null, [{ id: "1" }], [{ id: a.id, me: "x" }], tooMany]) {
      expect(await addAccountGroups(db, token, bad)).toMatchObject({
        ok: false,
        error: { code: "VALIDATION" },
      });
    }
    expect(await db.userGroup.count()).toBe(0);
  });

  it("needs a session", async () => {
    const a = await group("A");
    await tokenOf(SU);
    expect(await addAccountGroups(db, UNKNOWN_TOKEN, [{ id: a.id }])).toEqual(
      SIGNED_OUT,
    );
    expect(await listAccountGroups(db, UNKNOWN_TOKEN)).toEqual(SIGNED_OUT);
    expect(await db.userGroup.count()).toBe(0);
  });
});

it("hides a database failure behind the usual message, and logs it", async () => {
  const boom = () => Promise.reject(new Error("disk full"));
  const broken = {
    $transaction: boom,
    session: { findUnique: boom, deleteMany: boom },
  } as unknown as PrismaClient;
  for (const result of [
    await signIn(broken, SU),
    await getAccount(broken, UNKNOWN_TOKEN),
    await signOut(broken, UNKNOWN_TOKEN),
    await deleteAccount(broken, UNKNOWN_TOKEN),
    await addAccountGroups(broken, UNKNOWN_TOKEN, []),
    await setAccountGroupMe(broken, UNKNOWN_TOKEN, { groupId: MISSING_ID }),
    await listAccountGroups(broken, UNKNOWN_TOKEN),
  ]) {
    expect(result).toEqual(UNEXPECTED);
  }
  expect(errorSpy).toHaveBeenCalledTimes(7);
});
