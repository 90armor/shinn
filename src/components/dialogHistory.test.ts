import { beforeEach, describe, expect, it, vi } from "vitest";
import { createDialogHistory } from "./dialogHistory";

type Entry = { href: string; mark: boolean };

/**
 * A browser with a history, a clock, and Next as the other listener: `seen`
 * counts the Back / Forward moves it was told about. back() moves later, as in
 * a browser: run() lets everything due happen.
 */
function createBrowser(entries: Entry[] = [page("/"), page("/g")]) {
  let at = entries.length - 1;
  let now = 0;
  let queue: { run: () => void; at: number }[] = [];
  const browser = {
    seen: 0,
    /** Steps back we asked for. */
    asked: 0,
    /** The step back asked for never happens (another navigation won). */
    stuck: false,
    entries: () => entries.map(({ href, mark }) => (mark ? `${href}*` : href)),
    here: () => entries[at].href,
    canGoForward: () => at < entries.length - 1,
    move(by: number) {
      if (!entries[at + by]) throw new Error("left the app");
      at += by;
      if (!dialogs.popped()) browser.seen += 1;
    },
    /** Next goes to a page. */
    navigate(href: string) {
      entries = [...entries.slice(0, at + 1), page(href)];
      at += 1;
    },
    /** Next refreshes the page: it writes its own state over the mark. */
    refresh() {
      entries[at] = page(entries[at].href);
    },
    reload() {
      dialogs = createDialogHistory(port);
      dialogs.started();
    },
    run(ms = 0) {
      const end = now + ms;
      for (;;) {
        const [next] = queue.sort((a, b) => a.at - b.at);
        if (!next || next.at > end) break;
        queue = queue.filter((job) => job !== next);
        now = next.at;
        next.run();
      }
      now = end;
    },
  };
  const later = (run: () => void, ms: number) =>
    void queue.push({ run, at: now + ms });
  const port = {
    href: () => entries[at].href,
    marked: () => entries[at].mark,
    push: () => {
      entries = [
        ...entries.slice(0, at + 1),
        { href: entries[at].href, mark: true },
      ];
      at += 1;
    },
    mark: () => {
      entries[at] = { ...entries[at], mark: true };
    },
    back: () => {
      browser.asked += 1;
      if (!browser.stuck) later(() => browser.move(-1), 0);
    },
    later,
  };
  let dialogs = createDialogHistory(port);
  return Object.assign(browser, {
    /** Opens a dialog; `close` is any way of closing it. */
    open() {
      const dialog = { isOpen: true, close: () => {} };
      const closed = dialogs.opened(() => dialog.close());
      dialog.close = () => {
        if (!dialog.isOpen) return;
        dialog.isOpen = false;
        closed();
      };
      return dialog;
    },
    leaveFirst: (go: () => void) => dialogs.leaveFirst(go),
    rendered: () => dialogs.rendered(),
  });
}

function page(href: string): Entry {
  return { href, mark: false };
}

let browser: ReturnType<typeof createBrowser>;
beforeEach(() => {
  browser = createBrowser();
});

describe("Back with a dialog open", () => {
  it("closes the dialog and stays on the page; the next Back leaves", () => {
    const dialog = browser.open();
    expect(browser.entries()).toEqual(["/", "/g", "/g*"]);

    browser.move(-1);
    browser.run();
    expect(dialog.isOpen).toBe(false);
    expect(browser.here()).toBe("/g");
    // Same page: Next must not restore it (that drops a save on its way).
    expect(browser.seen).toBe(0);

    browser.move(-1);
    expect(browser.here()).toBe("/");
    expect(browser.seen).toBe(1);
  });

  it("closes it also after a refresh dropped the mark", () => {
    const dialog = browser.open();
    browser.refresh();
    browser.move(-1);
    expect(dialog.isOpen).toBe(false);
    expect(browser.here()).toBe("/g");
  });

  it("leaves a jump over several pages to Next", () => {
    browser.open();
    browser.move(-2);
    expect(browser.here()).toBe("/");
    expect(browser.seen).toBe(1);
  });
});

describe("a dialog closed any other way", () => {
  it("leaves no dead Back press, however often it is opened", () => {
    for (let i = 0; i < 3; i++) {
      browser.open().close();
      browser.run();
      expect(browser.here()).toBe("/g");
      expect(browser.canGoForward()).toBe(true);
    }
    expect(browser.entries()).toEqual(["/", "/g", "/g*"]);
    expect(browser.seen).toBe(0);
    browser.move(-1);
    expect(browser.here()).toBe("/");
  });

  it("does so after a refresh dropped the mark (a save)", () => {
    const dialog = browser.open();
    browser.refresh();
    dialog.close();
    browser.run();
    browser.move(-1);
    expect(browser.here()).toBe("/");
  });

  it("hands its entry to a dialog that opens at once", () => {
    const list = browser.open();
    list.close();
    const form = browser.open();
    browser.run();
    // The same entry: not one off and another on.
    expect(browser.asked).toBe(0);
    expect(browser.entries()).toEqual(["/", "/g", "/g*"]);
    browser.move(-1);
    expect(form.isOpen).toBe(false);
    expect(browser.here()).toBe("/g");
  });

  it("gives a dialog opened during the step back an entry of its own", () => {
    browser.open().close();
    let form = { isOpen: false };
    // Due after the hand-over wait, before the browser has moved.
    const back = vi.fn(() => {
      form = browser.open();
    });
    const move = browser.move;
    browser.move = (by) => {
      if (!back.mock.calls.length) back();
      move(by);
    };
    browser.run();
    expect(form.isOpen).toBe(true);
    browser.move(-1);
    expect(form.isOpen).toBe(false);
    expect(browser.here()).toBe("/g");
  });

  it("does not step back once the page has changed by itself", () => {
    // Create group finished with the Menu open.
    const menu = browser.open();
    browser.navigate("/new-group");
    menu.close();
    browser.run(5_000);
    expect(browser.here()).toBe("/new-group");
  });
});

describe("an entry whose dialog is gone", () => {
  it("is stepped off when Forward reaches it", () => {
    browser.open().close();
    browser.run();
    browser.move(1);
    browser.run();
    expect(browser.here()).toBe("/g");
    expect(browser.canGoForward()).toBe(true);
  });

  it("tells Next both moves when it is reached from another page", () => {
    const menu = browser.open();
    browser.navigate("/new-group");
    menu.close();
    browser.run();
    browser.move(-1);
    browser.run();
    expect(browser.here()).toBe("/g");
    expect(browser.seen).toBe(2);
  });

  it("is stepped off after a reload with the dialog open", () => {
    browser.open();
    browser.reload();
    browser.run();
    browser.move(-1);
    expect(browser.here()).toBe("/");
  });

  it("is still known as one after a refresh while the dialog was open", () => {
    browser.open();
    browser.refresh();
    browser.rendered();
    expect(browser.entries()).toEqual(["/", "/g", "/g*"]);
    browser.reload();
    browser.run();
    browser.move(-1);
    expect(browser.here()).toBe("/");
  });

  it("marks no page of its own", () => {
    browser.rendered();
    const menu = browser.open();
    browser.navigate("/new-group");
    browser.rendered();
    menu.close();
    expect(browser.entries().at(-1)).toBe("/new-group");
  });
});

describe("leaving the page from inside a dialog", () => {
  it("steps off the entry first, so Back returns to the page once", () => {
    const menu = browser.open();
    const go = vi.fn(() => browser.navigate("/about"));
    expect(browser.leaveFirst(go)).toBe(true);
    menu.close();
    expect(go).not.toHaveBeenCalled();
    browser.run(5_000);
    expect(go).toHaveBeenCalledTimes(1);
    expect(browser.entries()).toEqual(["/", "/g", "/about"]);
    expect(browser.here()).toBe("/about");
  });

  it("has nothing to do with no dialog's entry to leave", () => {
    const go = vi.fn();
    expect(browser.leaveFirst(go)).toBe(false);
    browser.run(5_000);
    expect(go).not.toHaveBeenCalled();
  });

  it("goes after the step back that a close already began", () => {
    browser.open().close();
    const go = vi.fn(() => browser.navigate("/"));
    browser.leaveFirst(go);
    browser.run(5_000);
    expect(browser.entries()).toEqual(["/", "/g", "/"]);
  });

  it("goes anyway when the step back never comes", () => {
    browser.open();
    browser.stuck = true;
    const go = vi.fn();
    browser.leaveFirst(go);
    browser.run(5_000);
    expect(go).toHaveBeenCalledTimes(1);
  });
});

it("a step back that never comes does not swallow the next Back", () => {
  browser.stuck = true;
  browser.open().close();
  browser.run(5_000);
  browser.stuck = false;
  browser.move(-1);
  expect(browser.seen).toBe(1);
});
