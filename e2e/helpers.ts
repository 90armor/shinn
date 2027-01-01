import {
  expect,
  type Locator,
  type Page,
  type Request,
} from "@playwright/test";

/**
 * Clicks a Modal opener until its dialog is open. Before React hydrates, the
 * button has no click handler and a click does nothing (known UX gap, see
 * docs/decisions.md), so the click is retried on a condition, never a sleep.
 */
export async function openDialog(
  page: Page,
  opener: Locator,
  name: string,
): Promise<Locator> {
  const dialog = page.getByRole("dialog", { name });
  await expect(async () => {
    if (!(await dialog.isVisible())) await opener.click();
    await expect(dialog).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  return dialog;
}

/**
 * Waits until a dialog that was closed has taken its own history entry off
 * (src/components/dialogHistory.ts). That step back comes just after the
 * dialog is hidden: it would cancel a goto or reload started before it, and
 * undo a scroll. Also before moving a mocked clock on. Forward is then
 * possible, which nothing on the page shows, so it asks the Navigation API.
 */
export async function steppedBack(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { navigation: { canGoForward: boolean } })
            .navigation.canGoForward,
      ),
    )
    .toBe(true);
  // The browser puts the page's scroll position back just after that: a test
  // that scrolled in between was scrolled back.
  await page.evaluate(async () => {
    for (let frame = 0; frame < 2; frame++) {
      await new Promise(requestAnimationFrame);
    }
  });
}

/**
 * A Members tab row: one button whose accessible name starts with the
 * member's name ("Bo Bo In 2 of 2 expenses owes 3,333 MMK").
 */
export function memberRowButton(scope: Locator, name: string): Locator {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return scope.getByRole("button", { name: new RegExp(`^${escaped}(?: |$)`) });
}

/**
 * Opens a member's dialog from their row. It starts on the detail view, named
 * after the member ("Su (you)" for the one chosen in "Who are you?"), or on
 * "Edit member" in a group with nothing to explain yet (no expense, no
 * payment).
 */
export async function openMember(
  page: Page,
  scope: Locator,
  name: string,
): Promise<Locator> {
  const row = memberRowButton(scope, name);
  const dialog = page
    .getByRole("dialog", { name, exact: true })
    .or(page.getByRole("dialog", { name: `${name} (you)`, exact: true }))
    .or(page.getByRole("dialog", { name: "Edit member" }));
  await expect(async () => {
    if (!(await dialog.isVisible())) await row.click();
    await expect(dialog).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  return dialog;
}

/** Opens a member's "Edit member" view (the name field). */
export async function openRenameMember(
  page: Page,
  scope: Locator,
  name: string,
): Promise<Locator> {
  const member = await openMember(page, scope, name);
  const edit = page.getByRole("dialog", { name: "Edit member" });
  if (!(await edit.isVisible())) {
    await member.getByRole("button", { name: "Rename" }).click();
  }
  await expect(edit).toBeVisible();
  return edit;
}

/**
 * Opens a member's Remove confirmation: Remove… switches the member's dialog
 * to "Remove member?", from either view.
 */
export async function openRemoveMember(
  page: Page,
  scope: Locator,
  name: string,
): Promise<Locator> {
  const member = await openMember(page, scope, name);
  await member.getByRole("button", { name: "Remove…" }).click();
  const dialog = page.getByRole("dialog", { name: "Remove member?" });
  await expect(dialog).toBeVisible();
  return dialog;
}

/**
 * KeepGroupCurrent's check (refreshIfChangedAction): the one Server Action
 * whose body is exactly a group id and a time. Form saves are multipart.
 */
export function isGroupCheck(request: Request): boolean {
  return (
    request.method() === "POST" &&
    request.headers()["next-action"] !== undefined &&
    /^\["[0-9a-f-]{36}","\d{4}-\d\d-\d\dT[\d:.]+Z"\]$/.test(
      request.postData() ?? "",
    )
  );
}

/** Any other Server Action: a save, or the groups lists' own questions. */
export function isServerAction(request: Request): boolean {
  return (
    request.method() === "POST" &&
    request.headers()["next-action"] !== undefined &&
    !isGroupCheck(request)
  );
}

/**
 * Counts Server Action calls: Next.js sends each one as a POST with the
 * `next-action` header (ACTION_HEADER in next/dist/client/components/
 * app-router-headers.js). A network check, so no accessible selector applies.
 * Read `.count` after the action's visible result. Leaves out the group
 * page's timed check, which can come at any moment.
 */
export function countServerActions(page: Page): { readonly count: number } {
  const counter = { count: 0 };
  page.on("request", (request) => {
    if (isServerAction(request)) counter.count += 1;
  });
  return counter;
}

/**
 * Waits until React has hydrated `element`. For a page with no Modal, where
 * openDialog can't prove hydration. A click before hydration is a known gap
 * (docs/decisions.md), so tests wait instead of encoding it. Uses a React
 * internal: hydrated DOM nodes get a `__reactProps$<random>` key.
 */
export async function waitForHydration(element: Locator): Promise<void> {
  await expect
    .poll(
      () =>
        element.evaluate((node) =>
          Object.keys(node).some((key) => key.startsWith("__reactProps$")),
        ),
      {
        message:
          "React never hydrated the element: no __reactProps$ key on it (a React internal; check it after a React upgrade)",
        timeout: 15_000,
      },
    )
    .toBe(true);
}

export type GroupTab = "Expenses" | "Members" | "Payments" | "Activity";

/**
 * Opens a group page tab (unless it is open) and returns its panel. Closed
 * panels are `hidden`, so a test opens the tab before using what is in it.
 * Retried like openDialog: a click before React hydrates does nothing.
 */
export async function openTab(page: Page, name: GroupTab): Promise<Locator> {
  const tab = page.getByRole("tab", { name });
  await expect(async () => {
    if ((await tab.getAttribute("aria-selected")) !== "true") {
      await tab.click();
    }
    await expect(tab).toHaveAttribute("aria-selected", "true", {
      timeout: 1_000,
    });
  }).toPass({ timeout: 15_000 });
  return page.getByRole("tabpanel", { name });
}

/** The page's one main "Add expense" button (who-pays-whom or Get started card). */
export function addExpenseOpener(page: Page): Locator {
  return page.getByRole("button", { name: "Add expense", exact: true });
}

// Expense dates are checked by the server against its real clock (from the
// same day a year ago to today, in the browser's time zone), so the dates
// here are relative to the real day, never fixed. Derived from the UTC day:
// 2+ days back (up to a year) is in range in every time zone. The range
// errors themselves are unit-tested (schema, service).
const DAY_MS = 24 * 60 * 60 * 1000;
export function utcDay(offsetDays: number): string {
  return new Date(Date.now() + offsetDays * DAY_MS).toISOString().slice(0, 10);
}

const MONTH_NAMES = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(
  " ",
);
/** "2026-03-05" -> "5 Mar 2026", as the expense list shows a date. */
export function dayText(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return `${day} ${MONTH_NAMES[month - 1]} ${year}`;
}

const MONTHS_LONG =
  "January February March April May June July August September October November December".split(
    " ",
  );
const WEEKDAYS_LONG =
  "Sunday Monday Tuesday Wednesday Thursday Friday Saturday".split(" ");
/** "2026-03-05" -> "Thursday, 5 March 2026": a calendar day button's name. */
export function longDay(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return `${WEEKDAYS_LONG[weekday]}, ${day} ${MONTHS_LONG[month - 1]} ${year}`;
}
/** "2026-03-05" -> "March 2026": the calendar's heading. */
export function monthHeading(isoDate: string): string {
  const [year, month] = isoDate.split("-").map(Number);
  return `${MONTHS_LONG[month - 1]} ${year}`;
}

/** The DatePicker's button, named "Date <shown date>". */
export function dateField(scope: Locator): Locator {
  return scope.getByRole("button", { name: /^Date / });
}

/**
 * Picks a day in the DatePicker by mouse: opens the calendar, steps to the
 * day's month with Previous/Next month, clicks the day. Checks the calendar
 * closes and the button shows the day.
 */
export async function pickDate(scope: Locator, isoDate: string) {
  const field = dateField(scope);
  if ((await field.getAttribute("aria-expanded")) !== "true") {
    await field.click();
  }
  const calendar = scope.getByRole("grid");
  const heading = scope.getByRole("heading", { level: 3 });
  const target = monthHeading(isoDate);
  for (let step = 0; step < 24; step++) {
    const shown = (await heading.textContent()) ?? "";
    if (shown === target) break;
    const [shownMonth, shownYear] = shown.split(" ");
    const shownKey = `${shownYear}-${String(MONTHS_LONG.indexOf(shownMonth) + 1).padStart(2, "0")}`;
    const earlier = isoDate.slice(0, 7) < shownKey;
    await scope
      .getByRole("button", { name: earlier ? "Previous month" : "Next month" })
      .click();
    await expect(heading).not.toHaveText(shown);
  }
  await expect(heading).toHaveText(target);
  await calendar
    .getByRole("button", { name: longDay(isoDate), exact: true })
    .click();
  await expect(calendar).toBeHidden();
  await expect(field).toHaveAccessibleName(`Date ${dayText(isoDate)}`);
}

const WEEKDAYS = "Sun Mon Tue Wed Thu Fri Sat".split(" ");

/** "Thu 17 Dec": an Expenses list date heading's date ("Today · Thu 17 Dec"). */
export function shortDayText(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const weekday =
    WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return `${weekday} ${day} ${MONTH_NAMES[month - 1]}`;
}

/**
 * An Expenses list row: the button whose name starts with the description
 * (then "Paid by … · split …", the amount). `expenses` is the open tab panel.
 */
export function expenseRowButton(expenses: Locator, description: string) {
  const escaped = description.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return expenses.getByRole("button", { name: new RegExp(`^${escaped}`) });
}

/** Opens an expense's detail view from its row; the dialog is titled by the description. */
export async function openExpenseDetail(
  page: Page,
  expenses: Locator,
  description: string,
): Promise<Locator> {
  return openDialog(page, expenseRowButton(expenses, description), description);
}

/** Opens an expense's detail view, then Edit: returns the "Edit expense" dialog. */
export async function openEditExpense(
  page: Page,
  expenses: Locator,
  description: string,
): Promise<Locator> {
  const detail = await openExpenseDetail(page, expenses, description);
  await detail.getByRole("button", { name: "Edit", exact: true }).click();
  const edit = page.getByRole("dialog", { name: "Edit expense" });
  await expect(edit).toBeVisible();
  return edit;
}

/**
 * The toast region (Toast.tsx): bottom centre, inside the open dialog while
 * one is open. No role or label tells it from a form's own status line, hence
 * the data attribute.
 */
export function toast(page: Page): Locator {
  return page.locator("[data-toast-region]");
}

/** keepFormOnFailure's shared message (CONNECTION_ERROR), as a form shows it. */
export const CONNECTION_FAILED = /^Error: Connection problem\. Try again\. /;

/** Every Server Action's request fails, as with no connection, until undone. */
export async function failActions(page: Page): Promise<() => Promise<void>> {
  const url = "**/groups/*";
  await page.route(url, (route) =>
    route.request().headers()["next-action"]
      ? route.abort("internetdisconnected")
      : route.continue(),
  );
  return () => page.unroute(url);
}

/**
 * From now on the server saves what a form sends, but its answer never comes
 * back. Returns a function that gives the connection back.
 */
export async function loseAnswers(page: Page): Promise<() => Promise<void>> {
  const url = "**/groups/*";
  await page.route(url, async (route) => {
    if (route.request().headers()["next-action"]) {
      await route.fetch();
      await route.abort("connectionreset");
    } else await route.continue();
  });
  return () => page.unroute(url);
}

/**
 * A who-pays-whom row's own "A pays B amount" text. Its button repeats the
 * line in hidden text (its accessible name), so the first match is the row's.
 */
export function debtLine(scope: Locator, line: string): Locator {
  return scope.getByText(line, { exact: true }).first();
}

/**
 * Marks a who-pays-whom line paid, given its button, with the keyboard: a
 * click could land where the test last clicked, and then counts as a double
 * tap (repeatTap.ts). Waits for the pause after a change (SettleLines).
 * Presses with a pointer: markPaid.spec.ts.
 */
export async function markPaid(button: Locator): Promise<void> {
  await expect(button).toBeEnabled();
  await button.press("Enter");
}
