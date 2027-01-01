# Feature Pattern

Every feature copies `src/features/group/` (Create group). Keep the same files, names and layering, but only the layers the feature needs: no DB access means no `service.ts`/`actions.ts` (`balance/` derives from loaded rows; device-only state such as recent groups stays in the browser, not in the DB).

## Layout and naming

- Feature folder is singular: `src/features/<name>/`. Routes are plural: `src/app/<names>/new`, `src/app/<names>/[id]`.
- `schema.ts` — zod schema built from `src/lib/validation.ts` pieces + inferred types.
- `service.ts` — `fn(db: PrismaClient, input: unknown): Promise<Result<T>>`. The only code that queries the DB (one exception: `/api/health`'s constant `SELECT 1`, see Security).
- `formState.ts` — pure, built on `src/lib/formState.ts` (`readFormFields`, `toFormState`, `fieldError`, `formError`): the feature's field list, initial state, `readXForm`, `toXFormState`, and a form-level error function bound to its visible fields. It may export only those; the form then imports `fieldError` from `src/lib/formState` directly (member does this; group keeps thin wrappers for its existing exports).
- `actions.ts` — `"use server"` actions, thin. A feature may have several actions and forms (member: add + remove).
- `<Thing>Form.tsx` — `"use client"` form (`useActionState`), PascalCase.
- Tests sit next to each file: `schema.test.ts`, `service.test.ts`, `formState.test.ts`.

## Layers

`page → action → service → db`. Pages and actions reach the DB only through services, passing them `getDb()`; besides that they call only pure helpers that never touch the DB (e.g. `readXForm`/`toXFormState`, `toBalanceView`). The one exception is `/api/health` (see Security).

- **Validation lives in the service only.** Services take `input: unknown` and always run `parseWith(schema, input)`, for writes and reads (ids too, via `idSchema`). Every caller goes through the service; never skip validation. Validation is always server-side. No HTML `required` (users see the server's messages); `maxLength` is fine as a UX aid when it uses the same constant from `src/lib/limits.ts`, but name inputs set none, since it counts code units (docs/decisions/groups-members.md) (no `required` and no literal `maxLength`: enforced by `eslint.config.mjs`; what lint misses: docs/decisions/tooling.md › JSX and E2E lint rules). One exception: `recordActivity(tx, groupId, entry)` (`src/features/activity/service.ts`) is called only by other services, inside their transaction, after they validated and scoped their own input; it takes a typed entry, re-checks it with `activityEntrySchema` and throws on a broken one (a programmer bug), so the change rolls back. Never call it from an action or page (enforced by `eslint.config.mjs`). Another: `purgeDeletedExpenses(db, now)` (`src/features/expense/service.ts`) and `purgeDeletedGroups(db, now)` (`src/features/group/service.ts`) take no user input (only the clock), return nothing and log their own failure; deletes, restores and the group page call them before their own work.
- **The service takes the db as a parameter.** App code passes `getDb()`; tests pass `createTestDb().db`.
- **Import boundaries** (enforced by `eslint.config.mjs`, tested in `src/eslintRules.test.ts`; why: docs/decisions/tooling.md › Import boundaries in ESLint):
  - Prisma (`@prisma/*`, `@/generated/prisma`) only in `src/server/`, `service.ts` and tests.
  - `@/server/db` only in entry points (`page.tsx`, `route.ts`, `actions.ts`) and `src/server/`; never in a service or a test.
  - A component (`.tsx` other than `page.tsx`) imports a service only with `import type`; a constant it shares with the service lives in a pure file (`ACTIVITY_LIST_LIMIT` in `activityView.ts`).
  - `src/lib` rules: src/lib/README.md. Outside `src/lib`, imports across folders use `@/`, never `../` (tests exempt).
- **Results, not throws.** Expected failures return `fail(appError(...))`: `VALIDATION` (with a field map), `NOT_FOUND`, `CONFLICT`. DB calls sit in `try/catch`: log the details with `console.error("[<feature>] …", error)` and return `UNEXPECTED` with a generic message. Never send DB errors to the user.
- **Return shaped objects** (e.g. `Group = { id, name, currency }`), never raw rows.
- **A deleted thing is kept as a copy** (`DeletedExpense`, `DeletedGroup`, JSON) so it can be restored. A new column on Expense or ExpenseParticipant must also go into the expense copy and back out on restore (`deleteExpense`, `restoreExpense`), and any new table or column into the group copy (`deletedGroupDataSchema`, `deleteGroup`, `restoreGroup`; `src/features/group/restore.test.ts` fails until it is), or a restore loses it.
- **The action is thin:** `values = readXForm(formData)` → `result = await service(getDb(), values)` → on failure `return toXFormState(result.error, values)`. On success: `redirect(...)` when the user goes to another page (create group); `refresh()` from `next/cache` and return the cleared state when the change stays on the current page (add/remove member). Call `redirect` outside any `try/catch` (it throws); `refresh()` does not throw, and only works inside a Server Action. Two exceptions: delete group leaves the page from the client (`router.replace("/")` in `LeaveDeletedGroup`, after the action returns), because the group must first be dropped from this device's recent list; see docs/decisions.md › Delete group; and Mark as paid, one press with no dialog: it has no `useActionState` and no alert, says every outcome in a toast, and uses `aria-disabled` instead of `disabled` while it saves, because its line usually goes and takes the form and the focus with it; it also refreshes when nothing was saved because the line's payments changed. See docs/decisions/balance-settle.md › Mark as paid with one press. Edit expense also refreshes on a CONFLICT, so its form can show what changed: docs/decisions/expenses.md › Edit of an expense changed meanwhile. Add expense refreshes on a CONFLICT too and sends the form back without its id (docs/decisions/forms-and-pages.md › A retried Add expense is saved once).

## Form state and errors

- State is `{ error: AppError | null; values }`: plain and serializable. `values` are the raw strings the user typed.
- Field errors go to the component's `error` prop (`Input`, `RadioGroup`). Errors not tied to a visible field (`_root`, `UNEXPECTED`, …) show at the top in a `role="alert"` paragraph that starts with "Error:" (not Edit expense's "Not saved yet" notice, DESIGN_SYSTEM.md).
- React 19 resets uncontrolled fields after an action, so every field's `defaultValue`/`defaultChecked` comes from `state.values`. Both text and choices are then redisplayed after a failed submit.
- Disable the submit button while `pending` (no double-create).
- Wrap the form's action in `keepFormOnFailure` (`src/components/`): a failed request then shows an error in the form instead of replacing the page and dropping what was typed. A form that must also post without JavaScript gives the server render the raw action, see docs/decisions/forms-and-pages.md › Create group kept when the request fails.
- A form that can be longer than a phone screen puts `useShowError(state)` (`src/components/`) on its `<form>`: a failed submit then scrolls to its first error.

## Pages that read the DB (Cache Components)

- `params` and DB rows are request data. Do the lookup in an async child component inside `<Suspense fallback={…}>`. Never put `"use cache"` on user data.
- Map `VALIDATION` and `NOT_FOUND` to `notFound()` (a malformed id is never a 500). Throw for `UNEXPECTED`.
- `notFound()` after the shell is sent shows the 404 page with **HTTP status 200** plus a `noindex` tag. This is expected; see `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/loading.md` (Status codes → "When does streaming start?"). Tests and manual checks assert the page body, not the status.
- No `revalidatePath` is needed while nothing is cached. For a mutation that stays on the page, the action calls `refresh()` (`node_modules/next/dist/docs/01-app/03-api-reference/04-functions/refresh.md`): it re-renders the current route in the same response.

## What to test

- Schema: valid, blank, whitespace-only, too long, bad enum values, Burmese text.
- formState: FormData mapping (missing / File / extra keys), error → state, `fieldError` / `formError`.
- Service, with `createTestDb()`: write then read back, trimming, invalid input inserts nothing, `NOT_FOUND`, malformed id, Unicode round-trip, a failing fake db → `UNEXPECTED` + logged. Uniqueness → `CONFLICT` (including a `Promise.all` race). Child rows: an id from another parent (another group) → `NOT_FOUND` when a row is loaded or changed by its id, or a field `VALIDATION` when an insert checks membership (expense payer/participants, settlement from/to); nothing is written or changed, with the exact same result as a missing id (full equality, not only the code).
- Actions and pages stay thin enough to need no unit tests; cover them in the PR's manual test table. Exception: a production or security guard in a page (e.g. a dev-only route's `notFound()` in production) gets a unit test next to the page; see docs/decisions.md (`/dev/components` must 404 in production).
- Tests first, for every change with logic (features, fixes, hooks, scripts): write them against stubs before the implementation, show them failing on an assertion (not "cannot find module"), then implement. A change with nothing to unit-test says "no test" and why in the plan: prose needs nothing more; a config change is shown by a measurement with and without it instead, recorded in its area file under `docs/decisions/` (Decisions log below).

## E2E

- Unit tests (Vitest) are the default: schemas, formState, services, `src/lib` logic, section rendering and every edge case.
- Add or extend an E2E test (Playwright, `e2e/*.spec.ts`) only for a user flow that crosses pages, Server Actions and browser-only behaviour (Modals, hydration, `refresh()`). One happy path per flow; edge cases stay in unit tests.
- Exception to the line above: every Modal form gets E2E checks for both transitions after a submit, close on success and stay open on error. Node unit tests (`environment: "node"`) cannot see them. If an error is unreachable or impractical to reach through user input, force a server rejection in the test (e.g. set a hidden field to an invalid value before submit) and say why in a test comment.
- Selectors are what a user sees: role, label, text. Add a test id only when no accessible selector exists, and say why.
- No fixed sleeps (`waitForTimeout`): use auto-waiting actions and web-first `expect` (`waitForTimeout` is an `eslint.config.mjs` error; lint misses other sleeps: docs/decisions/tooling.md › JSX and E2E lint rules).
- Each test creates its own group, so tests never depend on each other or on old rows.
- Expected amounts are derived from the lib rules (`splitEqually`, `computeTransfers`), written next to the assertion.
- The E2E server uses its own ports (3100, and 3101 with signing in on) and `./data/e2e.db`; never dev.db or docker.db.

## Types

`strict` is on. ESLint blocks `any` and `@ts-ignore`, and allows `@ts-expect-error` only with a description. On top of that (test files are exempt):

- A raw value from outside the code (form data, URL params, DB string/JSON columns, `JSON.parse`) that no schema or check has seen yet is narrowed by a zod schema or a type guard such as `isCurrencyCode(value): value is CurrencyCode` (`src/lib/currency.ts`). An `as` cast, `!` or `@ts-expect-error` on it is allowed only right after a check that proves the type (`storedSplit` in `src/features/expense/service.ts`).
- Any other `!` needs a reason: a comment saying why it holds, or a `Map` lookup on a key the same function put in that map (`src/lib/balance.ts`).
- A feature's exported input/output types (`*Input`, `*Data` in `schema.ts`) are `z.input`/`z.output`/`z.infer` of its schema, never a hand-written copy that can drift from it.

## Security

Signing in is optional and opens no group, so the id in a URL is the only access control for a group. An account's own rows (`src/features/account/service.ts`) are reached only through the session cookie's token, never by an id or email the caller sends. Ids are UUID v4 (`@default(uuid(4))`, `idSchema = z.uuidv4().toLowerCase()`). Never use sequential or time-ordered ids (autoincrement, cuid v1, uuid v1/v7) for anything reachable by URL. Every `@id` in `prisma/schema.prisma` is `String @default(uuid(4))`, and a composite `@@id` uses only relation fields that reference `id` (tested in `src/server/prismaIds.test.ts`; what it misses: docs/decisions/database.md › UUID v4 ids).

- Every Server Action is a public POST: treat every FormData value, hidden ids included, as forged. Entry points (action, page, route handler) reach the DB only through services, passing them `getDb()`, as in Layers; besides that they may call pure helpers that never touch the DB (`readXForm`/`toXFormState`, `toBalanceView`). The one exception is /api/health's constant `SELECT 1` (no input, no user data).
- The service checks every id with `idSchema` and scopes every read and write by `groupId` (`where: { id, groupId }`, or `findMany({ where: { groupId, id: { in: ids } } })` as a membership check before an insert). Never load or change a child row by its id alone (tested as in What to test › Service, child rows).

## Decisions log

The log lives in `docs/decisions/`, one file per area (index and "Names cited": `docs/decisions.md`). Entry format:

```
### <Short title>

<Decision, 1–2 sentences.> Why: <reason>. [Rejected: <option>, because <reason>.] [Limit: <still-true gap>.] (<branch>)
```

- About 5 sentences; Keep (below) wins over length. Every decision sentence comes before "Why:". Sub-bullets only for a list of rules.
- Reference a branch name, not a bare `#N`: this history holds share-expense PRs (#1–#50) and shinn PRs (from #1), so a number alone is ambiguous. For an existing PR reference `#N` (not other `#` text such as "Tab #2" or a colour), look it up in both repos (`gh pr view N -R 90armor/share-expense` and `-R 90armor/shinn`). It becomes a branch only when exactly one PR's title or branch matches what the entry describes (or a branch already named next to it). Otherwise: `share-expense#N` or `shinn#N` only when a source names the repo: the old text itself, or git history (for example, the entry's own branch merged in that repo right after that PR); the human reviewer confirms a git-history source from the disposition table. Else keep `#N (repo unknown)`. Never pick a repo without a source. Both lookups and the reason go in the disposition table.
- A branch or date missing from the old text is added only from `git log` or the PR, and the source goes in the disposition table; otherwise the entry has none.
- An entry cited by name (the index's "Names cited", or a code or doc comment) gets a `##` or `###` heading with exactly that name. A cited name that describes an entry ("the effect entry") or points to more than one place keeps its Names cited row, and the condensing PR writes into that row the heading(s) it leads to. If a heading must differ from a cited name, the Names cited row and the citing comments change in the same PR.
- A new measured entry gives the result, the tool version and the date; the procedure goes in the PR body.
- Until a file is condensed (below), its old bullets are not edited: a new decision, or a change to an old one, is a new-format entry at the end of its section. The condensing PR merges them and marks the file: its line 3 becomes `Condensed (<branch>). Index and where to add entries: [docs/decisions.md](../decisions.md).` In a condensed file (line 3 starts with "Condensed"), a changed decision is edited in place; no "Supersedes" entry.

Condensing an area file (one file per PR, small files two at a time; money.md first; the log is zoned since chore/zone-decisions-log):

- Keep: the decision; why (including reasons like "bigint is not JSON-serializable"); a rejected option in one clause when it explains the choice; limits and open gaps still true; "user's choice" decisions; money and security invariants; anything a code or doc comment cites, including the explanation a comment defers to even when it describes code; the branch.
- Drop or shorten: superseded wording (write the current state; "(was … until <branch>)" only when it explains code that still looks odd); detail the code shows and no comment defers to (point to the file); measurement procedures (keep result, version, date); review-round anecdotes. History stays in git and the PRs.
- Never change a fact. A forecast is a sentence about work not yet done when it was written ("X will be …" about one planned change, "later PRs …", "PR <branch> must …"). For a sentence about planned work, take the first case that fits: (1) a rule or invariant, in any wording ("must", "will be", "never", "any … will"), is not a forecast and follows Keep, Drop or shorten and the sentence on wording outside forecasts below; (2) a forecast that came true in full (its work may have done more than it said) and that the code does not contradict is rewritten with no other change to what it says, in the present tense when it names a state the code shows today and in the past tense otherwise (a one-time action such as a migration, or work only a later entry, `git log` or a PR shows), with its source as a pointer in the entry and in its disposition-table row; or it is dropped under Drop or shorten (history only, or detail the code shows); (3) a forecast whose plan a later entry changed or dropped, or whose done work a later entry records, is superseded wording; (4) a forecast the code now contradicts, or whose work was done differently, dropped, or only partly done (even if the rest is still planned), is a stale fact; (5) a forecast whose work is all still pending (a later phase, a Revisit condition) is an open gap and is kept like any limit (it may move into `Limit:`). Drop or shorten still applies to the rest of any sentence, and the row names it. Outside forecasts, superseded wording (a later entry changed the decision) follows Drop or shorten and is not a stale fact, and wording the code now contradicts with no later entry recording the change is a stale fact. A stale fact is not corrected: its meaning stays as in the old text, it is listed in the PR body and in the index's `## Open follow-ups` (file, entry, what is stale), and it is fixed in its own PR.
- Checks: a throwaway scratchpad script (not committed) lists every bullet of the old file, top-level and nested, and checks citations: a cited name the heading rule covers, and every heading a Names cited row names, must find that heading; text matching is only for bare `docs/decisions.md` citations, which the script maps through the Names cited row or the comment's own words. The PR body has a disposition table, one row per bullet: kept / merged into <heading> / dropped, with the reason (superseded by <heading>; shown by <path>; history only), and "forecast rewritten" with its source in any row with a rewritten forecast, plus every PR `#N` with both lookups, its outcome and the reason, and any added branch or date with its source. The human reviewer compares old and new fact by fact with that table; `code-reviewer` and `work-reviewer` run as usual. The Final report checks (`format:check`, `lint`, `typecheck`, `test`) run as for any PR, plus the file size before and after.

## Plan

Show the plan and wait for the user's OK before changing files (CLAUDE.md › Working Rules). Search existing code first (`src/lib/README.md`). The plan lists:

- every file created or changed;
- which of them are zoned (`.github/CODEOWNERS`), with the pattern each one matches;
- the tests, and which one fails first and why, or "no test" with the reason (What to test);
- E2E: added or extended, or "not needed" with the reason (E2E above);
- a live check: what the user runs by hand (interactive session, browser), or "none";
- risks.

Plan review: before you show the plan, write it to `plan.md` in your scratchpad, starting with the user's task line, and run the `work-reviewer` subagent in plan mode with that path. Revise the plan once for its findings. Then show the revised plan, the reviewer's findings verbatim (do not summarise or re-rank them), and, separately, what you did with each: changed in the plan, or not changed and why. Do not re-run it on the revised plan: the user reviews that. Its **For the user to decide** items go to the user as questions; don't decide them yourself.

## Final report

The reviewer sees only the final message you paste. Put everything the prompt or plan asked them to see in that FINAL message, not only in mid-work updates.

The final report must contain:

1. A checklist of every requested item and where it lives (file or location), plus the manual test table when there is one (What to test). Then the checks run (`format:check`, `lint`, `typecheck`, `test`, and `test:e2e` when the plan's E2E line runs it) and the mutation checks, each with its result and the commit made from the tree it checked (the checks run just before that commit).
2. The first failing test output from the stubs: assertion failures, not "cannot find module".
3. The full code of new pure logic (services, `src/lib` functions), plus short snippets for anything the plan flagged.
4. Side effects outside the repo: pushes, PRs, Docker containers, images, volumes, databases or ports you touched, including the user's own dev environment.
5. What you could NOT verify.
6. `code-reviewer` findings. After committing, run `git fetch origin`, write `git diff --stat origin/main...HEAD` and `git diff origin/main...HEAD` to a file outside the repo (your scratchpad), and run the `code-reviewer` subagent with that path. Paste its findings verbatim (do not summarise or re-rank them), then, separately, what you did with each: fixed, or not fixed and why. After fixes, commit and run the checks in item 1 again on the fix (for a fix to prose only, `format:check` is enough; for a new rule or safety check, its mutation check too). Run `code-reviewer` at most twice: a second run happens only when round one left a **High** finding, and you send it only the fix: write `git diff --stat <round-one commit>..HEAD` and `git diff <round-one commit>..HEAD` to a file outside the repo, not the whole diff. The reviewer still reads the working tree for context. **For the human reviewer** comes from the round-one diff of the whole branch, so keep that list from round one.
7. `work-reviewer` findings. Once items 1–6 are written (item 1 names the commit each check ran on, item 6 the commit each `code-reviewer` round reviewed), write to your scratchpad: `plan.md` (the user's task line, then the approved plan with any changes the user asked for at approval), `report.md` (the report so far), a fresh `review.diff` (as in item 6) and `commits.txt` (`git log --format='%h %s' origin/main..HEAD`). Start this item with the plan review from the plan stop (its findings verbatim and what you did with each). Run the `work-reviewer` subagent in report mode with the four paths. Skip report mode when the diff changes only `.md` files or files under `docs/`: say "report mode skipped: docs only" in this item (the plan review still runs). Any other change, even a small chore, gets the report review. Paste its findings verbatim, then, separately, what you did with each: fixed, or not fixed and why. A fix that changes any file in the repo is committed, then the checks and `code-reviewer` run again on it, as in item 6. When round one led to any change, wait for that `code-reviewer` round and answer it in item 6, then run `work-reviewer` once more with all four files written again (a fresh `review.diff` and `commits.txt`, and `report.md` including this item from round one), and paste both rounds; when nothing changed, don't. A fix after the last run still re-runs the checks and `code-reviewer`, and item 5 names its commit as not reviewed by `work-reviewer`. A finding still open stays here, marked "not fixed" with the reason.

PR body: the sections of `.github/pull_request_template.md`. Summary; How I checked = the live-check result (when the plan has one), the manual test table (What to test), then items 1–7, with the zoned files; Checklist, ticked only where true. Push and open the PR only when the user says so (CLAUDE.md › Git Workflow).

For a new rule or safety check, show it can fail (mutation check): break the code on purpose, show the tests fail, undo it with an Edit, then show `git diff` is empty. Never undo with `git checkout` or `git restore`.

Before you start a dev server or container, check what already runs on the port and which database it uses. Never write test data into the user's dev database.
