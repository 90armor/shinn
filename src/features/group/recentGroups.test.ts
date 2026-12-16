import { describe, expect, it } from "vitest";
import {
  RECENT_GROUPS_KEY,
  RECENT_GROUPS_EVENT,
  RECENT_GROUPS_MAX,
  announceRecentGroupsChange,
  forgetGroup,
  groupIdFromPath,
  parseRecentGroups,
  readRecentGroupsRaw,
  rememberGroup,
  subscribeRecentGroups,
  updateRecentGroups,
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
