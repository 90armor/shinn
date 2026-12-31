import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  forgetGroup,
  parseRecentGroups,
  RECENT_GROUPS_EVENT,
  RECENT_GROUPS_KEY,
  rememberGroup,
  setMe,
  updateRecentGroups,
  type RecentGroup,
} from "@/features/group/recentGroups";
import {
  ACCOUNT_KEY,
  parseAccountStatus,
  writeAccountStatus,
} from "./accountStatus";
import { createAccountSync } from "./accountSync";

const uuid = (n: number) =>
  `6f1c2b3a-4d5e-4f60-8a7b-${String(n).padStart(12, "0")}`;
const T1 = "2026-12-30T05:00:00.000Z";
const T2 = "2026-12-31T05:00:00.000Z";
const SU = { name: "Su Myat", email: "su@example.com" };
const BAGAN = { id: uuid(1), name: "Bagan" };
const OFFICE = { id: uuid(2), name: "Office" };
const HOUSE = { id: uuid(3), name: "House" };
const [ME, OTHER] = [uuid(101), uuid(102)];

/** This device's storage, and the account as the server keeps it. */
let stored: Map<string, string>;
let account: RecentGroup[];
/** Groups the server does not know (deleted). */
let gone: Set<string>;
let signedIn: boolean;
let target: EventTarget;
let sync: ReturnType<typeof createAccountSync>;

const getStorage = () => ({
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => void stored.set(key, value),
});
const load = vi.fn<() => Promise<unknown>>();
const addGroups =
  vi.fn<
    (g: Pick<RecentGroup, "id" | "me">[]) => Promise<RecentGroup[] | null>
  >();
const saveMe =
  vi.fn<(id: string, me: string | null | undefined) => Promise<boolean>>();

const answer = () =>
  structuredClone({
    enabled: true,
    account: signedIn ? SU : null,
    ...(signedIn && { groups: account }),
  });

const device = () => parseRecentGroups(stored.get(RECENT_GROUPS_KEY) ?? null);
const putOnDevice = (list: RecentGroup[]) =>
  updateRecentGroups(getStorage, () => list);
/** A change made on the page, which the sync then hears of. */
const change = (how: (list: RecentGroup[]) => RecentGroup[]) => {
  updateRecentGroups(getStorage, how);
  return sync.changed();
};

beforeEach(() => {
  stored = new Map();
  account = [];
  gone = new Set();
  signedIn = true;
  target = new EventTarget();
  load.mockReset().mockImplementation(async () => answer());
  // As addAccountGroups: adds, fills a missing `me`, never replaces one.
  addGroups.mockReset().mockImplementation(async (groups) => {
    for (const { id, me } of groups) {
      if (gone.has(id)) continue;
      const old = account.find((g) => g.id === id);
      if (!old) {
        const name = [BAGAN, OFFICE, HOUSE].find((g) => g.id === id)!.name;
        account = [...account, { id, name, updatedAt: T1, me }];
      } else if (old.me === undefined) account = setMe(account, id, me);
    }
    return structuredClone(account);
  });
  saveMe.mockReset().mockImplementation(async (id, me) => {
    account = setMe(account, id, me);
    return true;
  });
  sync = createAccountSync({
    getStorage,
    target: () => target,
    load,
    addGroups,
    saveMe,
  });
});

describe("someone who is not signed in", () => {
  it("keeps the list as it is, and nothing of it is sent", async () => {
    signedIn = false;
    putOnDevice([{ ...BAGAN, me: ME }]);
    expect(await sync.check()).toBe("signed-out");
    await change((list) => rememberGroup(list, OFFICE));
    expect(device()).toEqual([OFFICE, { ...BAGAN, me: ME }]);
    expect(addGroups).not.toHaveBeenCalled();
    expect(saveMe).not.toHaveBeenCalled();
    expect(parseAccountStatus(stored.get(ACCOUNT_KEY))).toEqual({
      enabled: true,
      account: null,
    });
  });

  it("keeps the list when their session ended", async () => {
    putOnDevice([BAGAN]);
    await sync.check();
    signedIn = false;
    addGroups.mockClear();
    expect(await sync.check()).toBe("signed-out");
    await change((list) => rememberGroup(list, OFFICE));
    expect(device().map((g) => g.id)).toEqual([OFFICE.id, BAGAN.id]);
    expect(addGroups).not.toHaveBeenCalled();
  });
});

describe("signing in", () => {
  it("puts both lists together, on the device and in the account", async () => {
    putOnDevice([{ ...BAGAN, me: ME }]);
    account = [{ ...OFFICE, updatedAt: T1, me: null }];
    expect(await sync.check()).toBe("signed-in");
    expect(device()).toEqual([
      { ...BAGAN, updatedAt: T1, me: ME },
      { ...OFFICE, updatedAt: T1, me: null },
    ]);
    expect(account.map((g) => g.id).sort()).toEqual([BAGAN.id, OFFICE.id]);
    expect(parseAccountStatus(stored.get(ACCOUNT_KEY))?.account).toEqual(SU);
  });

  it("sends the whole list in its order, ids and answers only", async () => {
    putOnDevice([{ ...BAGAN, updatedAt: T2, me: ME }, OFFICE]);
    account = [OFFICE];
    await sync.check();
    expect(addGroups.mock.calls).toEqual([
      [[{ id: BAGAN.id, me: ME }, { id: OFFICE.id }]],
    ]);
  });

  it("takes the account's name and answer, and the later time", async () => {
    putOnDevice([
      { id: BAGAN.id, name: "Old name", updatedAt: T1, me: OTHER },
      { ...OFFICE, updatedAt: T2 },
    ]);
    account = [
      { ...BAGAN, updatedAt: T2, me: ME },
      { ...OFFICE, updatedAt: T1 },
    ];
    await sync.check();
    expect(device()).toEqual([
      { ...BAGAN, updatedAt: T2, me: ME },
      { ...OFFICE, updatedAt: T2 },
    ]);
    expect(addGroups).not.toHaveBeenCalled();
    expect(saveMe).not.toHaveBeenCalled();
  });

  it("gives the account an answer it does not have", async () => {
    putOnDevice([{ ...BAGAN, me: ME }]);
    account = [BAGAN];
    await sync.check();
    expect(account[0].me).toBe(ME);
    expect(device()[0].me).toBe(ME);
  });

  it("keeps a deleted group in the device's list, as without an account", async () => {
    gone.add(BAGAN.id);
    putOnDevice([BAGAN]);
    await sync.check();
    expect(device()).toEqual([BAGAN]);
    // It is not asked about again with every change.
    addGroups.mockClear();
    await sync.changed();
    expect(addGroups).not.toHaveBeenCalled();
  });

  it("tells the lists on the page, and only when something changed", async () => {
    const heard = vi.fn();
    target.addEventListener(RECENT_GROUPS_EVENT, heard);
    account = [BAGAN];
    await sync.check();
    expect(heard).toHaveBeenCalled();
    heard.mockClear();
    await sync.check();
    expect(heard).not.toHaveBeenCalled();
  });
});

describe("while signed in", () => {
  beforeEach(async () => {
    account = [{ ...BAGAN, me: ME }];
    await sync.check();
  });

  it("adds a group opened here", async () => {
    await change((list) => rememberGroup(list, OFFICE));
    expect(account.map((g) => g.id)).toEqual([BAGAN.id, OFFICE.id]);
  });

  it("asks the server nothing when nothing is new", async () => {
    await change((list) => rememberGroup(list, { ...BAGAN, updatedAt: T2 }));
    expect(addGroups).not.toHaveBeenCalled();
    expect(saveMe).not.toHaveBeenCalled();
  });

  it.each([OTHER, null, undefined])(
    "saves a changed answer (%s), once",
    async (me) => {
      await change((list) => setMe(list, BAGAN.id, me));
      await sync.changed();
      expect(saveMe.mock.calls).toEqual([[BAGAN.id, me]]);
      expect(device()[0].me).toBe(me);
      await sync.check();
      expect(device()[0].me).toBe(me);
    },
  );

  it("takes an answer changed on another device", async () => {
    account = [{ ...BAGAN, me: OTHER }];
    await sync.check();
    expect(device()[0].me).toBe(OTHER);
    expect(saveMe).not.toHaveBeenCalled();
  });

  it("tries an answer again that was not saved, and keeps it here meanwhile", async () => {
    saveMe.mockResolvedValueOnce(false).mockResolvedValueOnce(false);
    await change((list) => setMe(list, BAGAN.id, OTHER));
    expect(device()[0].me).toBe(OTHER);
    await sync.check();
    expect(device()[0].me).toBe(OTHER);
    expect(await sync.check()).toBe("signed-in");
    expect(account[0].me).toBe(OTHER);
    expect(device()[0].me).toBe(OTHER);
  });

  it("tries a group again that was not added, and keeps it here meanwhile", async () => {
    addGroups.mockRejectedValueOnce(new TypeError("fetch failed"));
    await change((list) => rememberGroup(list, OFFICE));
    expect(device().map((g) => g.id)).toEqual([OFFICE.id, BAGAN.id]);
    expect(await sync.check()).toBe("signed-in");
    expect(account.map((g) => g.id)).toContain(OFFICE.id);
  });

  it("changes nothing when the server gives no answer", async () => {
    const before = new Map(stored);
    load.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect(await sync.check()).toBe("failed");
    load.mockResolvedValueOnce({ error: "away" });
    expect(await sync.check()).toBe("failed");
    expect(stored).toEqual(before);
  });

  it("keeps what changed here while the server was asked", async () => {
    account = [{ ...BAGAN, me: ME }, OFFICE];
    putOnDevice([HOUSE, { ...BAGAN, me: ME }, OFFICE]);
    addGroups.mockImplementationOnce(async () => {
      // Forgotten (deleted here), answered and opened during the request.
      updateRecentGroups(getStorage, (list) =>
        rememberGroup(setMe(forgetGroup(list, OFFICE.id), BAGAN.id, OTHER), {
          id: uuid(4),
          name: "New",
        }),
      );
      return [...account, HOUSE];
    });
    await sync.check();
    expect(device().map((g) => [g.name, g.me])).toEqual([
      ["New", undefined],
      ["House", undefined],
      ["Bagan", OTHER],
    ]);
  });
});

describe("a group that went off the device's list", () => {
  beforeEach(async () => {
    account = [
      { ...BAGAN, me: ME },
      { ...OFFICE, me: ME },
    ];
    await sync.check();
  });

  it("does not come back with the next change, nor does an old name", async () => {
    await change((list) => forgetGroup(list, BAGAN.id));
    await change((list) =>
      rememberGroup(list, { id: OFFICE.id, name: "New name" }),
    );
    await change((list) => setMe(list, OFFICE.id, OTHER));
    expect(device()).toEqual([{ id: OFFICE.id, name: "New name", me: OTHER }]);
  });

  it("keeps the account's answer when it is opened again (Undo)", async () => {
    await change((list) => forgetGroup(list, BAGAN.id));
    await change((list) => rememberGroup(list, BAGAN));
    expect(saveMe).not.toHaveBeenCalled();
    await sync.check();
    expect(device().find((g) => g.id === BAGAN.id)?.me).toBe(ME);
  });
});

it("leaves off a new group that was deleted while it was being added", async () => {
  await sync.check();
  addGroups.mockImplementationOnce(async () => {
    updateRecentGroups(getStorage, (list) => forgetGroup(list, HOUSE.id));
    return [HOUSE];
  });
  await change((list) => rememberGroup(list, HOUSE));
  expect(device()).toEqual([]);
});

it("brings back a deleted group that the account has again (restored elsewhere)", async () => {
  account = [BAGAN];
  putOnDevice([BAGAN]);
  await sync.check();
  await change((list) => forgetGroup(list, BAGAN.id));
  await sync.check();
  expect(device()).toEqual([BAGAN]);
});

it("keeps an answer given before the first check has ended", async () => {
  account = [
    { ...BAGAN, me: ME },
    { ...OFFICE, me: ME },
  ];
  putOnDevice([{ ...BAGAN, me: ME }]);
  load.mockImplementationOnce(async () => {
    updateRecentGroups(getStorage, (list) =>
      setMe(
        rememberGroup(setMe(list, BAGAN.id, OTHER), OFFICE),
        OFFICE.id,
        OTHER,
      ),
    );
    return answer();
  });
  await sync.check();
  expect(device().map((g) => g.me)).toEqual([OTHER, OTHER]);
  expect(account.map((g) => g.me)).toEqual([OTHER, OTHER]);
});

it("keeps such an answer also when that first check failed", async () => {
  account = [{ ...BAGAN, me: ME }];
  putOnDevice([{ ...BAGAN, me: ME }]);
  load.mockRejectedValueOnce(new TypeError("fetch failed"));
  await sync.check();
  await change((list) => setMe(list, BAGAN.id, OTHER));
  await sync.check();
  expect(device()[0].me).toBe(OTHER);
  expect(account[0].me).toBe(OTHER);
});

it("keeps a group deleted, and one renamed, while the account was asked", async () => {
  account = [BAGAN, OFFICE];
  putOnDevice([BAGAN, OFFICE]);
  load.mockImplementationOnce(async () => {
    const late = answer();
    updateRecentGroups(getStorage, (list) =>
      rememberGroup(forgetGroup(list, BAGAN.id), {
        id: OFFICE.id,
        name: "New name",
      }),
    );
    return late;
  });
  await sync.check();
  expect(device()).toEqual([{ id: OFFICE.id, name: "New name" }]);
});

describe("another tab, where the person signed out", () => {
  let otherTab: ReturnType<typeof createAccountSync>;
  beforeEach(async () => {
    account = [BAGAN, OFFICE];
    otherTab = createAccountSync({
      getStorage,
      target: () => target,
      load,
      addGroups,
      saveMe,
    });
    await sync.check();
    await otherTab.check();
  });

  it("does not bring the list back here, nor send what is opened", async () => {
    otherTab.leave({ clearList: true });
    await change((list) => rememberGroup(list, HOUSE));
    expect(device()).toEqual([HOUSE]);
    expect(addGroups).not.toHaveBeenCalled();
  });

  it("sends nothing to the next person who signed in there", async () => {
    otherTab.leave({ clearList: true });
    load.mockResolvedValueOnce({
      enabled: true,
      account: { name: "Aung", email: "aung@example.com" },
    });
    await otherTab.check();
    await change((list) => rememberGroup(list, HOUSE));
    expect(addGroups).not.toHaveBeenCalled();
  });

  it("drops an answer that was on its way here", async () => {
    load.mockImplementationOnce(async () => {
      const late = answer();
      otherTab.leave({ clearList: true });
      return late;
    });
    expect(await sync.check()).toBe("signed-out");
    expect(device()).toEqual([]);
    expect(parseAccountStatus(stored.get(ACCOUNT_KEY))?.account).toBeNull();
  });

  it("drops an answer about the one before, once another signed in there", async () => {
    const aung = { name: "Aung", email: "aung@example.com" };
    load.mockImplementationOnce(async () => {
      const late = answer();
      otherTab.leave({ clearList: true });
      writeAccountStatus(getStorage, { enabled: true, account: aung });
      return late;
    });
    await sync.check();
    expect(device()).toEqual([]);
    expect(parseAccountStatus(stored.get(ACCOUNT_KEY))?.account).toEqual(aung);
  });

  it("drops a list that was on its way here", async () => {
    addGroups.mockImplementationOnce(async () => {
      otherTab.leave({ clearList: true });
      return [...account, { id: uuid(4), name: "From elsewhere" }];
    });
    await change((list) => rememberGroup(list, HOUSE));
    expect(device()).toEqual([]);
  });
});

describe("leaving the account", () => {
  beforeEach(async () => {
    account = [BAGAN];
    await sync.check();
  });

  it("empties the list on signing out, and keeps it when the account is deleted", () => {
    sync.leave({ clearList: false });
    expect(device()).toEqual([BAGAN]);
    expect(parseAccountStatus(stored.get(ACCOUNT_KEY))).toEqual({
      enabled: true,
      account: null,
    });
    sync.leave({ clearList: true });
    expect(device()).toEqual([]);
  });

  it("drops an answer that was still on its way", async () => {
    load.mockImplementationOnce(async () => {
      const late = answer();
      sync.leave({ clearList: true });
      return late;
    });
    expect(await sync.check()).toBe("signed-out");
    expect(device()).toEqual([]);
    expect(parseAccountStatus(stored.get(ACCOUNT_KEY))?.account).toBeNull();
  });

  it("sends nothing of what is opened after", async () => {
    sync.leave({ clearList: true });
    await change((list) => rememberGroup(list, OFFICE));
    expect(addGroups).not.toHaveBeenCalled();
    expect(device()).toEqual([OFFICE]);
  });
});
