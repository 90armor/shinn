import { describe, expect, it } from "vitest";
import {
  RECENT_GROUPS_KEY,
  type RecentGroupsStorage,
} from "@/features/group/recentGroups";
import { readMe, saveMe, type Me } from "./me";

const GROUP_ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const SU = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const AUNG = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";

/** One device: its storage and what the open page holds in memory. */
function device(entries: object[]) {
  const data = new Map([[RECENT_GROUPS_KEY, JSON.stringify(entries)]]);
  let full = false;
  const storage: RecentGroupsStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      if (full) throw new DOMException("full", "QuotaExceededError");
      data.set(key, value);
    },
  };
  const unsaved = new Map<string, Me>();
  return {
    read: () => readMe(() => storage, unsaved, GROUP_ID),
    save: (me: Me) => saveMe(() => storage, unsaved, GROUP_ID, me),
    /** As after a reload: only what was stored is left. */
    readFresh: () => readMe(() => storage, new Map(), GROUP_ID),
    setFull: (value: boolean) => void (full = value),
  };
}

describe("readMe and saveMe", () => {
  it("keeps the answer on the group's entry: a member, hidden, and taken back", () => {
    const { read, save, readFresh } = device([{ id: GROUP_ID, name: "Trip" }]);
    expect(read()).toBeUndefined();
    for (const me of [SU, null, AUNG, undefined]) {
      save(me);
      expect(read()).toBe(me);
      expect(readFresh()).toBe(me);
    }
  });

  it("storage that can't be reached: the open page still remembers", () => {
    const blocked = (): never => {
      throw new DOMException("blocked", "SecurityError");
    };
    const unsaved = new Map<string, Me>();
    saveMe(blocked, unsaved, GROUP_ID, SU);
    expect(readMe(blocked, unsaved, GROUP_ID)).toBe(SU);
  });

  it("a group no longer in the list: the open page still remembers", () => {
    const { read, save, readFresh } = device([]);
    save(SU);
    expect(read()).toBe(SU);
    expect(readFresh()).toBeUndefined();
  });

  it("a write that fails hides an older stored answer, until one is stored again", () => {
    const { read, save, readFresh, setFull } = device([
      { id: GROUP_ID, name: "Trip", me: SU },
    ]);
    setFull(true);
    save(undefined);
    expect(read()).toBeUndefined();
    save(AUNG);
    expect(read()).toBe(AUNG);
    expect(readFresh()).toBe(SU);
    setFull(false);
    save(null);
    expect(read()).toBeNull();
    expect(readFresh()).toBeNull();
  });
});
