import { describe, expect, it } from "vitest";
import {
  RECENT_GROUPS_KEY,
  RECENT_GROUPS_EVENT,
  RECENT_GROUPS_MAX,
  announceRecentGroupsChange,
  byLastUpdated,
  forgetGroup,
  formatUpdatedAt,
  groupIdFromPath,
  parseRecentGroups,
  readRecentGroupsRaw,
  refreshUpdatedAt,
  rememberGroup,
  setMe,
  subscribeRecentGroups,
  updateRecentGroups,
  withUpdatedAt,
  type RecentGroup,
  type RecentGroupsStorage,
} from "./recentGroups";

/** Distinct valid UUID v4s: the last 12 hex digits carry `n`. */
function groupId(n: number): string {
  return `6f1c2b3a-4d5e-4f60-8a7b-${n.toString(16).padStart(12, "0")}`;
}

function group(n: number): RecentGroup {
  return { id: groupId(n), name: `Group ${n}` };
}

function fakeStorage(initial: string | null = null) {
  const data = new Map<string, string>();
  if (initial !== null) data.set(RECENT_GROUPS_KEY, initial);
  const storage: RecentGroupsStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  };
  return { storage, stored: () => data.get(RECENT_GROUPS_KEY) ?? null };
}

const throwing = (): never => {
  throw new DOMException("blocked", "SecurityError");
};

describe("rememberGroup", () => {
  it("moves a revisited group to the front and keeps at most 10", () => {
    const list = Array.from({ length: RECENT_GROUPS_MAX }, (_, i) =>
      group(i + 1),
    );

    const revisited = rememberGroup(list, { id: groupId(5), name: "Renamed" });
    expect(revisited).toHaveLength(RECENT_GROUPS_MAX);
    expect(revisited[0]).toEqual({ id: groupId(5), name: "Renamed" });
    expect(revisited.filter((g) => g.id === groupId(5))).toHaveLength(1);

    const added = rememberGroup(list, group(11));
    expect(added.map((g) => g.id)).toEqual([
      groupId(11),
      ...list.slice(0, RECENT_GROUPS_MAX - 1).map((g) => g.id),
    ]);
  });

  it("adds to an empty list", () => {
    expect(rememberGroup([], group(1))).toEqual([group(1)]);
  });
});

const DEC_10 = "2026-12-10T08:00:00.000Z";
const DEC_16 = "2026-12-16T09:30:00.000Z";

describe("rememberGroup and updatedAt", () => {
  it("stores the group's last-updated time", () => {
    expect(rememberGroup([], { ...group(1), updatedAt: DEC_16 })).toEqual([
      { ...group(1), updatedAt: DEC_16 },
    ]);
  });

  it("keeps the stored time when the page gives none or an older one", () => {
    const list = [{ ...group(1), updatedAt: DEC_16 }];
    expect(rememberGroup(list, group(1))).toEqual(list);
    expect(rememberGroup(list, { ...group(1), updatedAt: DEC_10 })).toEqual(
      list,
    );
  });
});

describe("withUpdatedAt", () => {
  it("sets the server's times, keeps the later one, and leaves other groups", () => {
    const list = [
      group(1),
      { ...group(2), updatedAt: DEC_16 },
      { ...group(3), updatedAt: DEC_10 },
    ];
    expect(
      withUpdatedAt(list, {
        [groupId(1)]: DEC_10,
        [groupId(2)]: DEC_10,
        [groupId(9)]: DEC_16,
      }),
    ).toEqual([
      { ...group(1), updatedAt: DEC_10 },
      { ...group(2), updatedAt: DEC_16 },
      { ...group(3), updatedAt: DEC_10 },
    ]);
  });
});

describe("who you are in a group (me)", () => {
  const ME = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";

  it("opening the group again keeps who you are, and that you hid it", () => {
    for (const me of [ME, null]) {
      const list: RecentGroup[] = [group(1), { ...group(2), me }];
      expect(
        rememberGroup(list, { id: groupId(2), name: "Renamed" })[0],
      ).toEqual({ id: groupId(2), name: "Renamed", me });
    }
  });

  it("the server's times keep who you are", () => {
    const at = "2026-12-17T07:05:00.000Z";
    expect(
      withUpdatedAt(
        [
          { ...group(1), me: ME },
          { ...group(2), me: null },
        ],
        {
          [groupId(1)]: at,
          [groupId(2)]: at,
        },
      ),
    ).toEqual([
      { ...group(1), updatedAt: at, me: ME },
      { ...group(2), updatedAt: at, me: null },
    ]);
  });

  it("setMe changes that group only, and keeps its place and date", () => {
    const at = "2026-12-17T07:05:00.000Z";
    const list: RecentGroup[] = [group(1), { ...group(2), updatedAt: at }];
    const chosen = setMe(list, groupId(2), ME);
    expect(chosen).toEqual([group(1), { ...group(2), updatedAt: at, me: ME }]);
    expect(setMe(chosen, groupId(2), null)[1].me).toBeNull();
    expect(setMe(chosen, groupId(2), undefined)).toStrictEqual(list);
    // Not in the list: nothing to change, and no entry without a name.
    expect(setMe(list, groupId(3), ME)).toStrictEqual(list);
  });

  it("reads it back: null is not the same as missing, and a bad one drops only itself", () => {
    const stored = JSON.stringify([
      { ...group(1), me: ME.toUpperCase() },
      { ...group(2), me: null },
      group(3),
      { ...group(4), me: "Su" },
      { ...group(5), me: 7 },
    ]);
    expect(parseRecentGroups(stored)).toStrictEqual([
      { ...group(1), me: ME },
      { ...group(2), me: null },
      group(3),
      group(4),
      group(5),
    ]);
  });
});

describe("byLastUpdated", () => {
  it("puts the last updated first and groups with no time last, in stored order", () => {
    const list = [
      group(1),
      { ...group(2), updatedAt: DEC_10 },
      group(3),
      { ...group(4), updatedAt: DEC_16 },
    ];
    expect(byLastUpdated(list).map((g) => g.id)).toEqual([
      groupId(4),
      groupId(2),
      groupId(1),
      groupId(3),
    ]);
    // A copy: the stored order (which group was opened last) is unchanged.
    expect(list[0]).toEqual(group(1));
  });
});

describe("formatUpdatedAt", () => {
  const now = new Date(2026, 11, 17, 15, 0); // Thu 17 Dec, 3 PM local

  it("is the local time for an update earlier today", () => {
    const at = (h: number, m: number) =>
      formatUpdatedAt(new Date(2026, 11, 17, h, m).toISOString(), now);
    expect(at(0, 5)).toBe("12:05 AM");
    expect(at(9, 30)).toBe("9:30 AM");
    expect(at(12, 0)).toBe("12:00 PM");
    expect(at(14, 7)).toBe("2:07 PM");
  });

  it("is the short local day for an update before today", () => {
    // Just before local midnight: the UTC day can differ, the shown day must not.
    expect(
      formatUpdatedAt(new Date(2026, 11, 16, 23, 59).toISOString(), now),
    ).toBe("Wed 16 Dec");
    expect(
      formatUpdatedAt(new Date(2025, 11, 17, 10, 0).toISOString(), now),
    ).toBe("Wed 17 Dec");
  });
});

describe("refreshUpdatedAt", () => {
  it("asks for the stored ids, saves the times and announces once", async () => {
    const { storage, stored } = fakeStorage(
      JSON.stringify([group(1), group(2)]),
    );
    const asked: string[][] = [];
    const target = new EventTarget();
    let announced = 0;
    target.addEventListener(RECENT_GROUPS_EVENT, () => announced++);

    await refreshUpdatedAt(
      () => storage,
      async (ids) => {
        asked.push(ids);
        return { [groupId(2)]: DEC_16 };
      },
      target,
    );

    expect(asked).toEqual([[groupId(1), groupId(2)]]);
    expect(JSON.parse(stored() ?? "")).toEqual([
      group(1),
      { ...group(2), updatedAt: DEC_16 },
    ]);
    expect(announced).toBe(1);
  });

  it("asks nothing for an empty list", async () => {
    const { storage } = fakeStorage("[]");
    let calls = 0;
    await refreshUpdatedAt(
      () => storage,
      async () => {
        calls++;
        return {};
      },
      new EventTarget(),
    );
    expect(calls).toBe(0);
  });

  it("keeps the stored list when the request fails", async () => {
    const before = JSON.stringify([{ ...group(1), updatedAt: DEC_10 }]);
    const { storage, stored } = fakeStorage(before);
    const target = new EventTarget();
    let announced = 0;
    target.addEventListener(RECENT_GROUPS_EVENT, () => announced++);
    await expect(
      refreshUpdatedAt(
        () => storage,
        () => Promise.reject(new Error("offline")),
        target,
      ),
    ).resolves.toBeUndefined();
    expect(stored()).toBe(before);
    expect(announced).toBe(0);
  });
});

describe("forgetGroup", () => {
  it("removes only that id", () => {
    expect(forgetGroup([group(1), group(2), group(3)], groupId(2))).toEqual([
      group(1),
      group(3),
    ]);
    expect(forgetGroup([group(1)], groupId(9))).toEqual([group(1)]);
  });
});

describe("parseRecentGroups", () => {
  it("reads a stored list back", () => {
    const list = [group(1), { id: groupId(2), name: "ပုဂံခရီး" }];
    expect(parseRecentGroups(JSON.stringify(list))).toEqual(list);
  });

  it.each([
    ["nothing stored", null],
    ["bad JSON", "{not json"],
    ["an object", JSON.stringify({ id: groupId(1), name: "Trip" })],
    ["a string", JSON.stringify("Trip")],
    ["JSON null", "null"],
  ])("is empty for %s", (_label, raw) => {
    expect(parseRecentGroups(raw)).toEqual([]);
  });

  it("drops bad entries and keeps the good ones in order", () => {
    const raw = JSON.stringify([
      group(1),
      null,
      "Trip",
      { id: groupId(2) },
      { id: groupId(3), name: 42 },
      { id: groupId(4), name: "   " },
      // Not v4 (v1, time-based), nil, and not a UUID at all.
      { id: "6f1c2b3a-4d5e-1f60-8a7b-000000000006", name: "v1" },
      { id: "00000000-0000-0000-0000-000000000000", name: "nil" },
      { id: "../new", name: "path" },
      group(7),
    ]);
    expect(parseRecentGroups(raw)).toEqual([group(1), group(7)]);
  });

  it("keeps a long name from a group created before the 60-character limit", () => {
    // Older group rows can hold up to 100 characters (DESIGN_SYSTEM); the
    // group page writes the name as stored, so reading must not drop it.
    const old = { id: groupId(1), name: "x".repeat(100) };
    expect(parseRecentGroups(JSON.stringify([old]))).toEqual([old]);
  });

  it("reads updatedAt back, and drops only a bad time, not the group", () => {
    const raw = JSON.stringify([
      { ...group(1), updatedAt: DEC_16 },
      { ...group(2), updatedAt: "yesterday" },
      { ...group(3), updatedAt: 42 },
    ]);
    expect(parseRecentGroups(raw)).toEqual([
      { ...group(1), updatedAt: DEC_16 },
      group(2),
      group(3),
    ]);
  });

  it("trims names and drops extra fields", () => {
    const raw = JSON.stringify([
      { id: groupId(1), name: "  Trip  ", visits: 3 },
    ]);
    expect(parseRecentGroups(raw)).toEqual([{ id: groupId(1), name: "Trip" }]);
  });

  it("lowercases stored ids, so the same id in another case is a duplicate", () => {
    const raw = JSON.stringify([
      { id: groupId(1).toUpperCase(), name: "Upper" },
      { id: groupId(1), name: "Lower" },
    ]);
    expect(parseRecentGroups(raw)).toEqual([{ id: groupId(1), name: "Upper" }]);
  });

  it("keeps the first entry of a duplicated id", () => {
    const raw = JSON.stringify([group(1), { id: groupId(1), name: "Old" }]);
    expect(parseRecentGroups(raw)).toEqual([group(1)]);
  });

  it("keeps at most 10", () => {
    const list = Array.from({ length: 15 }, (_, i) => group(i + 1));
    expect(parseRecentGroups(JSON.stringify(list))).toEqual(
      list.slice(0, RECENT_GROUPS_MAX),
    );
  });
});

describe("readRecentGroupsRaw", () => {
  it("returns the stored string", () => {
    const { storage } = fakeStorage("[]");
    expect(readRecentGroupsRaw(() => storage)).toBe("[]");
  });

  it("is null when storage cannot be reached or read", () => {
    expect(readRecentGroupsRaw(throwing)).toBeNull();
    expect(
      readRecentGroupsRaw(() => ({ getItem: throwing, setItem: throwing })),
    ).toBeNull();
  });
});

describe("updateRecentGroups", () => {
  it("writes the changed list as JSON", () => {
    const { storage, stored } = fakeStorage(JSON.stringify([group(1)]));
    updateRecentGroups(
      () => storage,
      (list) => rememberGroup(list, group(2)),
    );
    expect(JSON.parse(stored() ?? "")).toEqual([group(2), group(1)]);
  });

  it("starts from a clean list when the stored value is broken", () => {
    const { storage, stored } = fakeStorage("{broken");
    updateRecentGroups(
      () => storage,
      (list) => rememberGroup(list, group(1)),
    );
    expect(JSON.parse(stored() ?? "")).toEqual([group(1)]);
  });

  it("does not throw when storage cannot be reached, read or written", () => {
    const change = (list: RecentGroup[]) => rememberGroup(list, group(1));
    expect(() => updateRecentGroups(throwing, change)).not.toThrow();
    expect(() =>
      updateRecentGroups(
        () => ({ getItem: throwing, setItem: throwing }),
        change,
      ),
    ).not.toThrow();
    expect(() =>
      updateRecentGroups(
        () => ({ getItem: () => "[]", setItem: throwing }),
        change,
      ),
    ).not.toThrow();
  });
});

describe("groupIdFromPath", () => {
  it("returns the id of a group page", () => {
    expect(groupIdFromPath(`/groups/${groupId(1)}`)).toBe(groupId(1));
    expect(groupIdFromPath(`/groups/${groupId(1)}/`)).toBe(groupId(1));
  });

  it("returns the lowercase id for an uppercase path, as stored in the list", () => {
    expect(groupIdFromPath(`/groups/${groupId(1).toUpperCase()}`)).toBe(
      groupId(1),
    );
  });

  it.each([
    null,
    "/",
    "/groups/new",
    "/groups/6f1c2b3a-4d5e-1f60-8a7b-000000000001",
    `/groups/${groupId(1)}/extra`,
    `/other/${groupId(1)}`,
  ])("is null for %s", (pathname) => {
    expect(groupIdFromPath(pathname)).toBeNull();
  });
});

describe("subscribeRecentGroups", () => {
  it("calls onChange for this tab's announce and for another tab's storage event, until unsubscribed", () => {
    const target = new EventTarget();
    let calls = 0;
    const unsubscribe = subscribeRecentGroups(target, () => {
      calls += 1;
    });

    announceRecentGroupsChange(target);
    expect(calls).toBe(1);
    // Node has no StorageEvent; the listener only needs the event type.
    target.dispatchEvent(new Event("storage"));
    expect(calls).toBe(2);

    unsubscribe();
    announceRecentGroupsChange(target);
    target.dispatchEvent(new Event("storage"));
    expect(calls).toBe(2);
  });

  it("announces with the shared event name", () => {
    const target = new EventTarget();
    const seen: string[] = [];
    target.addEventListener(RECENT_GROUPS_EVENT, (event) => {
      seen.push(event.type);
    });
    announceRecentGroupsChange(target);
    expect(seen).toEqual([RECENT_GROUPS_EVENT]);
  });
});
