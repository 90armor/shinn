import { describe, expect, it } from "vitest";
import {
  parseAccountAnswer,
  parseAccountStatus,
  readAccountRaw,
  writeAccountStatus,
} from "./accountStatus";

const ID = "6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const SU = { name: "Su Myat", email: "su@example.com" };

describe("the stored status", () => {
  it("comes back as written, with nothing else in it", () => {
    let stored: string | null = null;
    const storage = () => ({
      getItem: () => stored,
      setItem: (_key: string, value: string) => void (stored = value),
    });
    const status = { enabled: true, account: SU, groups: [{ id: ID }] };
    writeAccountStatus(storage, status);
    expect(parseAccountStatus(readAccountRaw(storage))).toEqual({
      enabled: true,
      account: SU,
    });
    expect(stored).not.toContain(ID);
  });

  it.each([undefined, null, "", "{", "[]", '{"enabled":"yes"}'])(
    "is unknown for %j",
    (raw) => expect(parseAccountStatus(raw)).toBeUndefined(),
  );

  it("is unknown, not an error, when storage is blocked", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    expect(readAccountRaw(blocked)).toBeNull();
    expect(() =>
      writeAccountStatus(blocked, { enabled: true, account: null }),
    ).not.toThrow();
  });
});

describe("parseAccountAnswer", () => {
  it("reads the groups as a device's list does: a broken one is dropped", () => {
    const good = { id: ID, name: "Bagan", me: null };
    expect(
      parseAccountAnswer({
        enabled: true,
        account: SU,
        groups: [good, { id: "1", name: "Bad" }],
      }),
    ).toEqual({ enabled: true, account: SU, groups: [good] });
    expect(parseAccountAnswer({ enabled: false, account: null })).toEqual({
      enabled: false,
      account: null,
      groups: [],
    });
  });

  it("throws on what is no answer", () => {
    for (const data of [null, "<html>", { error: "away" }])
      expect(() => parseAccountAnswer(data)).toThrow();
  });
});
