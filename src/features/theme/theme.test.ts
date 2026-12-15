import { describe, expect, it } from "vitest";
import {
  THEME_KEY,
  THEME_SCRIPT,
  THEMES,
  applyTheme,
  parseStoredTheme,
  readThemeChoice,
  restoreStoredTheme,
  saveThemeChoice,
  themeFromAttribute,
  type ThemeStorage,
} from "./theme";

function fakeStorage(initial: string | null = null) {
  const data = new Map<string, string>();
  if (initial !== null) data.set(THEME_KEY, initial);
  const storage: ThemeStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
  return { storage, data };
}

const blocked = (): never => {
  throw new DOMException("blocked", "SecurityError");
};

/** A storage whose every method throws (quota, private mode). */
const throwingStorage: ThemeStorage = {
  getItem: blocked,
  setItem: blocked,
  removeItem: blocked,
};

function fakeElement() {
  const attributes = new Map<string, string>();
  const root = {
    setAttribute: (name: string, value: string) =>
      void attributes.set(name, value),
    removeAttribute: (name: string) => void attributes.delete(name),
  };
  return { root, attributes };
}

describe("THEMES", () => {
  it("lists System, Light and Dark in that order", () => {
    expect(THEMES.map(({ value, label }) => [value, label])).toEqual([
      ["system", "System"],
      ["light", "Light"],
      ["dark", "Dark"],
    ]);
  });
});

describe("parseStoredTheme", () => {
  it.each(["light", "dark"] as const)("keeps %s", (value) => {
    expect(parseStoredTheme(value)).toBe(value);
  });

  it.each([null, "", "system", "Dark", " dark", "blue", '"dark"'])(
    "ignores %j",
    (raw) => {
      expect(parseStoredTheme(raw)).toBeNull();
    },
  );
});

describe("readThemeChoice", () => {
  it.each(["light", "dark"] as const)("returns a stored %s", (value) => {
    const { storage } = fakeStorage(value);
    expect(readThemeChoice(() => storage)).toBe(value);
  });

  it("is system when nothing is stored", () => {
    const { storage } = fakeStorage();
    expect(readThemeChoice(() => storage)).toBe("system");
  });

  it("is system for a bad stored value", () => {
    const { storage } = fakeStorage("blue");
    expect(readThemeChoice(() => storage)).toBe("system");
  });

  it("is system when reaching storage throws", () => {
    expect(readThemeChoice(blocked)).toBe("system");
  });

  it("is system when getItem throws", () => {
    expect(readThemeChoice(() => throwingStorage)).toBe("system");
  });
});

describe("saveThemeChoice", () => {
  it.each(["light", "dark"] as const)("stores %s under the key", (value) => {
    const { storage, data } = fakeStorage();
    saveThemeChoice(() => storage, value);
    expect([...data]).toEqual([[THEME_KEY, value]]);
  });

  it("removes the key for system", () => {
    const { storage, data } = fakeStorage("dark");
    data.set("shinn.recentGroups", "[]");
    saveThemeChoice(() => storage, "system");
    expect([...data]).toEqual([["shinn.recentGroups", "[]"]]);
  });

  it.each(["system", "light", "dark"] as const)(
    "does not throw for %s when reaching storage throws",
    (value) => {
      expect(() => saveThemeChoice(blocked, value)).not.toThrow();
    },
  );

  it.each(["system", "light", "dark"] as const)(
    "does not throw for %s when the storage methods throw",
    (value) => {
      expect(() => saveThemeChoice(() => throwingStorage, value)).not.toThrow();
    },
  );
});

describe("themeFromAttribute", () => {
  it.each([
    ["light", "light"],
    ["dark", "dark"],
    [null, "system"],
    ["", "system"],
    ["system", "system"],
    ["blue", "system"],
  ] as const)("%j → %s", (value, theme) => {
    expect(themeFromAttribute(value)).toBe(theme);
  });
});

describe("applyTheme", () => {
  it.each(["light", "dark"] as const)("sets data-theme to %s", (value) => {
    const { root, attributes } = fakeElement();
    applyTheme(root, value);
    expect([...attributes]).toEqual([["data-theme", value]]);
  });

  it("removes data-theme for system", () => {
    const { root, attributes } = fakeElement();
    attributes.set("data-theme", "dark");
    attributes.set("lang", "en");
    applyTheme(root, "system");
    expect([...attributes]).toEqual([["lang", "en"]]);
  });
});

describe("restoreStoredTheme", () => {
  it.each(["light", "dark"] as const)("puts a stored %s back", (value) => {
    const { root, attributes } = fakeElement();
    restoreStoredTheme(() => fakeStorage(value).storage, root);
    expect([...attributes]).toEqual([["data-theme", value]]);
  });

  it.each([
    ["nothing stored", () => fakeStorage().storage],
    ["a bad value", () => fakeStorage("blue").storage],
    ["blocked storage", blocked],
    ["throwing getItem", () => throwingStorage],
  ] as const)("keeps the page's choice with %s", (_, getStorage) => {
    const { root, attributes } = fakeElement();
    attributes.set("data-theme", "dark");
    restoreStoredTheme(getStorage, root);
    expect([...attributes]).toEqual([["data-theme", "dark"]]);
  });
});

// The inline <head> script, run with fake globals: it must apply only a valid
// stored theme and never throw (blocked storage must not break the page).
describe("THEME_SCRIPT", () => {
  function run(storage: Pick<Storage, "getItem">) {
    const { root, attributes } = fakeElement();
    const document = { documentElement: root };
    new Function("localStorage", "document", THEME_SCRIPT)(storage, document);
    return attributes;
  }

  it.each(["light", "dark"] as const)("applies a stored %s", (value) => {
    expect([...run(fakeStorage(value).storage)]).toEqual([
      ["data-theme", value],
    ]);
  });

  it.each([null, "", "system", "blue", '"dark"'])(
    "leaves <html> alone for %j",
    (raw) => {
      expect([...run(fakeStorage(raw).storage)]).toEqual([]);
    },
  );

  it("does not throw when storage throws", () => {
    expect([...run(throwingStorage)]).toEqual([]);
  });

  it("holds no data but the key and the theme names", () => {
    const literals = [...THEME_SCRIPT.matchAll(/"([^"]*)"/g)].map(([, s]) => s);
    expect([...new Set(literals)].sort()).toEqual(
      ["dark", "data-theme", "light", THEME_KEY].sort(),
    );
  });
});
