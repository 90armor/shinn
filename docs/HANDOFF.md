# Handoff

Read this first when you pick up Shinn in a new Claude account, project or thread. It holds what the repo alone does not tell you: decisions made in chat, work in progress, and how the user likes to work. Rules, scope and the phase checklist stay in `CLAUDE.md`, `README.md` and `docs/`; this file points to them and does not copy them.

Last updated: 2026-12-21, money is written one way everywhere, amount first: "4,625 MMK" (fix/money-format).

**Keep it current:** update this file in the same PR whenever a feature or fix is finished (CLAUDE.md › Working Rules).

## Where things are

| What                                       | Where                                                                                                                                                                                                                  |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| v1 scope (9 features)                      | `README.md` › v1 Scope                                                                                                                                                                                                 |
| Phase checklist (what is done)             | `README.md` › Phase Checklist › Phase 5                                                                                                                                                                                |
| Why things are the way they are            | `docs/decisions.md` and `docs/decisions/*.md`                                                                                                                                                                          |
| UI rules, tokens                           | `docs/DESIGN_SYSTEM.md`, preview at `/dev/components` (dev only)                                                                                                                                                       |
| How to build a feature, plan, final report | `docs/FEATURE_PATTERN.md`, `/work` and `/open-pr` skills in `.claude/skills/`                                                                                                                                          |
| Reviewers                                  | `.claude/agents/code-reviewer.md`, `.claude/agents/work-reviewer.md`                                                                                                                                                   |
| Browser checks (Playwright MCP)            | `.mcp.json`; when to use it: `CLAUDE.md` › Browser checks (Playwright MCP)                                                                                                                                             |
| UI mockups                                 | https://claude.ai/artifact/V8PJWHvpWP8imRdTHd5PMz (row B is the chosen direction; row D is phone). This artifact belongs to the 90Armor Claude account. Another account can open it only if the owner shares the link. |

## How the user likes to work

- Talk to the user in Burmese, short and simple. PR bodies follow the repo template (Burmese headings).
- Order for every PR: plan → user's OK → code → checks → ask before push → ask before opening the PR. Merging is always the user's job.
- One implementation PR per thread. Keep design talk in its own thread.
- Warn the user before the context fills: say so when usage passes about 70%, or when the next task (a full `/work` PR with E2E and reviewers is roughly 100–150k tokens) could push past auto-compact. Suggest a fresh thread then.
- When working remotely on the user's Mac, keep it awake for the whole task.
- If another Claude session may be working in the `shinn` folder, ask first, then work in a git worktree at `../shinn-<name>` (`git worktree add --no-track -b <prefix>/<name> ../shinn-<name> origin/main`). A new worktree needs `npm ci` and `npm run db:generate`, and has no `.env` (the user copies it; never read it). `test:e2e` always uses port 3100, so never run E2E in two folders at once.

## UI redesign (Phase 5)

Started 2026-12-15 because the user did not like the old UI. Process: discuss → mockups → confirm → code, in small PRs, each with a plan the user approves first. Do not re-ask these decisions.

### Confirmed decisions

1. Sidebar: logo, "+ New group", this device's group list. On phones it becomes a Menu drawer.
2. Fields: no border, soft fill, settings-style rows (label and hint on the left). Currency is a segmented control.
3. Create group: name, currency and members (chips) in one form; members are saved with the group.
4. New group shows a "Get started" card with 2 steps only: members, then Add expense. No Copy-link step.
5. The Get started card disappears after the first expense; the "who pays whom" card replaces it. While Get started shows, the tabs still show under it with the Members tab open first.
6. Group page: "who pays whom" hero with Mark paid, one main "Add expense"; the rest in tabs Expenses (by date) / Members / Payments (history + undo) / Activity. Header: Share summary, Copy link, Settings.
7. Settings: rename and delete group; currency shown read-only.
8. Share summary (new feature): plain-text template ("This expense" / "Who pays whom") with a "Split with Shinn · link" footer and a Copy text button. Lines are generic, so they work for equal splits too (line format: decision 17). The user's case: a daily office coffee run, one person pays, exact-amount split, paste the text into Viber or Messenger.
9. Per-person note (new feature): an optional "What?" note per person, **only in Exact amounts** splits.
10. Repeat (new feature): one "Repeat…" button on the group page lists past expenses, one row per description (if several share a name, the newest wins). Picking one opens Add expense prefilled, with the date set to today. Not auto-recurring. The mockup still says "Repeat last"; the build follows this rule, not the mockup.
11. Phone UI is in scope: sidebar → menu, dialogs → bottom sheets, full-width main actions (mockup row D). A native app maybe later.
12. Dark mode is part of the redesign. Light stays warm. Dark is a near-neutral, barely cool grey: paper `#17191a`, surface `#1f2223`, field `#292d2e`, border `#343839`, ink `#e8eaea`, muted `#a0a6a7`. Selected segment `#41494b` with bold text (no outline since decision 15's 2026-12-17 update). Teal, clay and sage accents unchanged. All text at least 4.8:1 contrast. Rejected: warm brown (muddy), teal-grey `#1f2527` (too green). Light tokens: field fill `#f1ede6`, selected segment `#ffffff`.
13. Order: redesign PRs first, then Per-person note, Share summary and Repeat.
14. Phone layout (2026-12-16): tab counts stay on phones (same as the web; a long count wraps under the label). The sheet's grab handle works (swipe down closes, like Close); Close stays for accessibility, so no top "Cancel" link (since PR G it is a ✕ in the title row, decision 28). Slide-up animation later.
15. Dark colours (2026-12-16): the secondary button is a soft `field` fill with no border, in light and dark (mockup C-Kit), not an outline. Updated 2026-12-17: the selected segment and open tab have **no outline** anywhere (Currency, group tabs, Share summary "What to share", Theme bar); they are marked by the `segment` fill, a `shadow-segment` lift (stronger than `shadow-card`, because white on the light field is only 1.17:1) and bold or ink text. `segment-edge` is gone. The user chose this to match the Share summary bubble.
16. Per-person note (2026-12-16): a note on a row with no amount is an error ("Enter an amount, or clear the note"), not dropped. Up to 40 characters. The Expenses list shows `name · note · amount`.
17. Share summary (2026-12-17): "This expense" is the **newest** expense (the Expenses list's first), not a per-expense Share button. The button sits in the group header next to Edit and shows once there is an expense. Plain text, so no font size or column alignment (they do not survive a paste into a chat app; user agreed 2026-12-17). Template: `COFFEE · Tue 15 Dec`, `Ellie paid 12.50 USD`, then `name  amount · note` per person (amount right after the name, note last, the payer's line ends `(paid)`); no "PAY <payer>" block. The currency is shown once (the total line, or the who-pays-whom heading `(USD)`), in the app's code style, not the mockup's `$`. No "Up to <date>" line in Who pays whom (the mockup has one): the balance also counts payments made after the newest expense's date. On a narrow phone the header buttons wrap under the group name. The preview bubble is `bg-segment` (white in light, the selected-segment grey in dark), like a chip on a field. The phone header "⋯" menu is its own later PR (user).
18. Repeat an expense (2026-12-17): "Repeat…" is a secondary button before Add expense in the who-pays-whom card (mockup B-Group); on phones the two share the row in equal halves (mockup D-Group). It shows once there is an expense, never on Get started. The list matches descriptions ignoring upper/lower case and outer spaces; expenses with no description are one "No description" row. A plain Add expense after a repeat starts blank. Details: `docs/decisions/expenses.md` › Repeat an expense.
19. Theme choice (2026-12-17): System / Light / Dark sits at the bottom of the sidebar, above the "Groups opened on this device" note (so also at the bottom of the phone Menu), as a segmented bar of icons (screen, sun, moon; the words are the accessible names and tooltips). No footer. The mockup has no theme control.
20. Group dates (2026-12-17): each group in the sidebar, the phone Menu and the home page list shows when it was **last updated**: the time ("2:05 PM") if today, else the day ("Thu 17 Dec"), in this device's time zone, in small muted text at the right end of its row (user), and the lists are sorted last updated first. "Updated" is the group's newest activity entry (any change: expense, payment, member, rename), never just opening it (user). Details: `docs/decisions/groups-members.md` › Share link, recent groups, page titles › Group dates.
21. UI review against the mockup (2026-12-17, thread "Review Shinn UI against mockup"): the fixes go in PRs A–G, one per thread: A group header, B who-pays-whom rows, C Expenses list + Expense detail view, D Members tab, E Add expense form, F home groups list, G toasts / skeleton / 404 / ☰. Su decided: the **Expenses list uses date headings** ("Today · Tue 16 Dec"); there is an **Expense detail view**; the **Members tab is text only** (no bar chart).
22. Group header (2026-12-17, PR A): by the group name one row `[⤴ Summary] [Copy link icon] [Edit icon]` (Su: icons alone where they are plain, icon + text where not); the big Group link box is gone, and a compact "Share link" field with a copy icon inside shows only with the "save this link" notice right after creating; the meta line adds the total spent (`MMK · 4 members · 188,000 spent`). On phones (below md) a "‹ Groups" + "⋯" bar replaces the Logo + Menu bar on a group page: "‹ Groups" goes to the home groups list (Su), "⋯" opens a sheet with the Share link field (Copy link), Share summary and Settings. Details: `docs/decisions/groups-members.md` › Share link, recent groups, page titles › Group header.
23. Who-pays-whom rows (2026-12-17, PR B): each line is one row: initials circles "BB → AU" (payer in `owe` colours, payee in `owed`; one-word names take two letters, "Aung" → "AU"; `src/lib/initials.ts`), the names on one line, ending in "…" (full text in `title` and the button label; a DESIGN_SYSTEM.md exception, Su), the amount in `tabular-nums` as a right-aligned column, written "65,000 MMK" with the currency small and muted (Su), then the button. On phones (below sm) the button says "Paid" (label still "Mark as paid: …") and the names sit over the amount; only the largest amounts on a 320px phone break onto another line.
24. Expenses list and Expense detail (2026-12-17, PR C): the list is grouped under date headings, `Today · Thu 17 Dec`, `Yesterday · Wed 16 Dec`, else `Mon 14 Dec` (the year added for another year), from the browser's today (the server render shows the plain day first); no row repeats its date. Each row is one button: the description over `Paid by Su · split 4 ways` (`for Aung` for one person, `split by amount`, `split by shares`), the amount as "65,000 MMK" (PR B's style), then `›`. It opens an Expense detail view in the row's Modal (bottom sheet on phones): the date, the big amount, chips `Paid by …` and `Split equally · 3 people`, then "Who owes what": each sharing person's initials, name, note (exact) or share count (shares), their part and under it `owes <payer>` or, for the payer, `gets back <rest>` (`paid` if it was all theirs). Footer: Close, Delete…, Edit; Edit switches the same Modal to the edit form, and the delete confirmation's Back returns to the view it came from. Not taken from the mockup: its DEC/14 date tile (Su chose headings), glow, fonts, the "History" box and the people not in the expense. Details: `docs/decisions/expenses.md` › Expenses list and Expense detail.
25. Members tab (2026-12-17, PR D): each row is one button, like an Expenses row: initials, the name, "In N of M expenses" (payer or sharer, counted once; shown once there is an expense), the net right-aligned as "gets back 73,000 MMK" / "owes 27,000 MMK" / "settled up" (no +/− with the words, Su; PR B's amount style), then `›`. It opens "Edit member": rename, and Remove… which switches it to "Remove member?" with Back. Su chose the row + dialog over a "Rename" link so the amount stays at the right edge on phones (there the words sit over the amount). Text only, no bar chart (Su). Details: `docs/decisions/groups-members.md` › Rename and delete › Members tab.
26. Add expense form (2026-12-17, PR E; Edit uses the same fields): Amount and Date side by side (two equal columns, phones too), Amount in big semibold text; the calendar still opens inline but spans the whole Amount | Date row (`DatePicker rightOfPair`; under 360px the calendar icon hides so "17 Dec 2026" fits). Description below them. Paid by and Shared by are pills (`RadioGroup` / `CheckboxGroup` `appearance="pills"`: rounded, teal `primary` fill with `on-primary` text and a ✓ when chosen, so it is never colour alone (the mockup's Paid by has no ✓; added after code review); native inputs stretched over the pill, 44px targets). Su chose Shared by as pills too. Split is a SegmentedControl `compact` (Equally | Exact amounts | Shares): labels never wrap; below sm smaller text and columns sized to their words, so it stays one row at 320px. The "at most 9,999,999,999" amount rule shows only with an Amount error. No glow or font from the redesign mockup.
27. Home page (2026-12-18, PR F): the user found the home page too bare and picked direction A, "Rich rows", from the PR F mockups (https://claude.ai/artifact/5Dx24F1pjNxqup8Rvx5zop, owned by the 90Armor account). With groups: "Your groups", "N groups on this device", one card of rows: initials tile, name, the group header's line ("MMK · 4 members · 188,000 spent", user: one format with the header, not the mockup's), the last-updated day at the right, a status pill with words ("3 to settle", "Settled up", "No expenses yet"; under the summary on phones). Phones: the note and a fixed "+ New group" bottom bar; from md New group sits by the heading and the sidebar has the note. First visit: "Split group costs and see who pays whom", three steps, Create a group, "No login · Share the link to invite · MMK, USD and more"; no sample who-pays-whom card (user). A blank main area until JS runs is fine (user), and the note says "…open it elsewhere." in both places (user). The overview comes from `getGroupsOverview` in `service.ts` (user chose the zoned service, with tests, over logic in the action). Details: `docs/decisions/groups-members.md` › Home groups list.
28. Toasts, skeleton, 404, icon buttons (2026-12-18, PR G; mockup https://claude.ai/artifact/GJzjUHjo1b87PdYeuk7swZ, 90Armor account): **every save shows a toast**, one style (user): bottom centre, 4 s, ink fill, one at a time; "Payment marked" has **Undo** (user); errors stay in the form; "Group created" keeps its notice. The group page loads as a grey skeleton of its shapes. The 404 page has no card: "404", heading, text, "Go to your groups" + "+ New group". The user asked to turn **every button that can take an icon** into one: ☰ Menu alone on phones; a ✕ closes the Menu drawer and **every dialog and sheet from its title row** (user's choice A over keeping the footer Close; supersedes decision 14's footer Close); icon + text on Add expense, Repeat…, Add member, New group, Copy text, Edit, Delete… / Remove… / Delete group…, Undo and the ⋯ sheet's buttons. Details: `docs/decisions/ui.md` › Toasts, loading skeleton, 404 and icon buttons.
29. Amount column on Members and Payments (2026-12-18, user): both tabs show the amount like an Expenses row, bold, right-aligned, "2.30 USD" with the currency small (`AmountText` `font-semibold`). Members: the amount in ink, "owes" / "gets back" small in the money colour **under** it (first in the DOM, so it still reads "owes 2.30 USD"); "settled up" alone, muted. Payments: "Shun paid Phyo" over the time, the amount, then the Undo button (icon alone below sm, for room at 320px); the Undo button's name and dialog keep the full "Shun paid Phyo 2.30 USD". Supersedes decision 25's "gets back 73,000 MMK" one line.
30. Date picker, Split bar and ✕ (2026-12-18, user: "looks bad", polish it as a UI specialist; mockup https://claude.ai/artifact/XPKjcGjdAmb6sZ5eWU9Bzq, 90Armor account): the calendar has the month on the left and Today + round ‹ › on the right, no footer; days are 40px circles (teal chosen; today teal with a dot); future days stay disabled but quieter. The Split bar sizes columns to their words at every width (bold "Exact amounts" spilled out of an equal column) and keeps the bold width so words don't shift. Every ✕ is a round 44px `size="icon"` Button. Details: `docs/decisions/ui.md` › Date picker, Split bar and ✕ polish.
31. Money format (2026-12-21, user OK on the UI polish plan, audit item 4; mockups https://claude.ai/artifact/8XEGwG55VqkWmdHKgaqeAm boards 2–3, 90Armor account): every amount reads amount first, then the code: "4,625 MMK", "30.00 USD". `formatMoney` now gives that order, so Activity, Repeat…, Mark as paid, aria labels, error messages and the Share summary text all follow; Expense detail's payer line is "gets back 112,500 MMK". Older decision texts that quote "MMK 1,234" (docs/decisions/*.md) describe the order of their time (no toast shows an amount, so none changed).

### Merged PRs

| PR  | What                                                                                                      |
| --- | --------------------------------------------------------------------------------------------------------- |
| #63 | v1 scope grows to 9 features (Share summary, Repeat, per-person note)                                     |
| #64 | Sidebar with this device's groups, Menu drawer on phones                                                  |
| #65 | Borderless field styles, field and segment tokens, cool-grey dark palette, SegmentedControl for currency  |
| #66 | Create group as settings-style rows with member chips; members saved with the group                       |
| #67 | Get started card on a new group, member count in the header                                               |
| #68 | Fix: Balance shows the debt a payment leaves after its expense is deleted                                 |
| #69 | Group page who-pays-whom card and Expenses / Members / Payments / Activity tabs                           |
| #71 | Phone layout: bottom sheets that close on a swipe down, one-row tabs, full-width main actions             |
| #72 | Dark colours: soft-fill secondary buttons, field hover and open-group fills, mockup selected-tab outline  |
| #73 | Per-person note on exact-amount splits, shown in the Expenses list                                        |
| #74 | Share summary: newest expense or who pays whom as plain text, with Copy text                              |
| #75 | Repeat an expense: Repeat… lists one row per description, opens Add expense filled in, dated today        |
| #76 | Theme choice as an icon segmented bar at the bottom of the sidebar and phone Menu                         |
| #77 | Selected segment and open tab without an outline (fill, stronger shadow, bold text)                       |
| #78 | Group last-updated time or day in the sidebar and home lists, last updated first                          |
| #79 | Group header: Summary, Copy link and Edit icons, total spent, phone "‹ Groups" + "⋯" bar                  |
| #80 | Who-pays-whom rows: initials A → B, a right-aligned 65,000 MMK column, a short Paid button on phones      |
| #81 | Expenses under date headings with short rows, and an Expense detail view with who owes what, Edit, Delete |
| #82 | Members tab rows as one button: initials, In N of M expenses, gets back / owes, Edit member dialog        |
| #83 | Add expense form: Amount beside Date, Paid by and Shared by as teal pills, a one-row Split bar            |
| #84 | Home page Your groups list with each group's summary and status, and a first-visit welcome                |
| #85 | Toasts after every save (Undo on Payment marked), group page skeleton, new 404 page, icon buttons with ✕  |
| #86 | Members and Payments show the amount bold and right-aligned, like Expenses                                |
| #87 | Calendar with Today and round arrows in its header, a Split bar that fits its words, round ✕ buttons      |
| #88 | Member removal names the payment when only a payment is left                                              |
| #90 | Playwright MCP for browser checks of UI changes, local dev server only                                    |
| #91 | Chip × tap areas no longer overlap when chips wrap onto more lines                                        |

### Next

Follow `README.md` › Phase 5, in this order:

1. Phone layout: done in #71 (bottom sheets with swipe-down close, tab row of equal columns, full-width main actions). The phone header came in #79 and the home groups list in PR F (item 10). The slide-up animation is later (user).
2. Dark colours: done in #72 (secondary button as a soft fill, `field` hover and open-group fills, `segment` chips). A full dark walkthrough found nothing else.
3. Per-person note: done in #73 (exact amounts only; docs/decisions/expense-split.md › Per-person note).
4. Share summary: done in #74 (decision 17; the code is `src/features/share/`).
5. Repeat an expense: done in #75 (decision 18; the code is in `src/features/expense/`, `repeatChoices.ts` and `RepeatList.tsx`).
6. Selected segment and open tab with no outline: done in #77 (decision 15 updated; docs/decisions/ui.md › Selected segment and open tab without an outline).
7. Theme choice in the sidebar: done in #76 (decision 19).
8. Group dates in the sidebar and home lists: done in #78 (decision 20).
9. UI review PRs A–G (decision 21). A, the group header with the phone "‹ Groups" + "⋯" bar: done in #79 (decision 22). B, the who-pays-whom rows: done in #80 (decision 23). C, the Expenses list date headings and Expense detail view: done in #81 (decision 24). D, the Members tab: done in #82 (decision 25). E, the Add expense form: done in #83 (decision 26). F, the home groups list: done in #84 (decision 27). G: done in #85 (item 10).
10. PR G, toasts / skeleton / 404 / icon buttons (decision 28): done in #85. The review PRs A–G are all done.
11. Amount column on Members and Payments (decision 29): done in #86.
12. Date picker, Split bar and ✕ polish (decision 30): done in #87.
13. Member removal message (from the post-redesign review): a member whose only record is a payment (its expense was deleted) is now told to undo the payment, not that they paid for or share an expense. Done in #88. Details: `docs/decisions/balance-settle.md` › Member removal message after an expense is deleted.

14. Playwright MCP for browser checks of UI changes (phone/desktop, light/dark): `.mcp.json` and CLAUDE.md › Browser checks, done in #90. Why: `docs/decisions/claude-workflow.md` › Playwright MCP.

15. Chip × tap areas (first Playwright MCP check, 2026-12-21): with `gap-1.5` the 44px × hit areas of wrapped chip rows overlapped by 6px and a tap there removed the chip below. The row gap is now 12px (`gap-x-1.5 gap-y-3`), so a row is 44px; E2E checks it at 320, 375 and 1280px. Done in #91.

16. UI polish plan (2026-12-21, user OK; 5 PRs from the walkthrough, mockups https://claude.ai/artifact/8XEGwG55VqkWmdHKgaqeAm). PR 1, money format (item 4, decision 31): this PR (fix/money-format). PRs 2–5 (phone group page, lists, forms, 404 + toast) come in their own threads.

Next: the rest of the UI polish plan (item 16), PRs 2–5. Still open from the walkthrough: at 320px the hero's "Add expense" wraps to two lines; at 375px a who-pays-whom row cuts the payee's name even for short two-word names; a long Activity line drops its time under it on the left. Small: Edit group shows no read-only currency (decision 7); "split 4 / ways" breaks on phones; a divider under the last row of the Get started and hero cards; long group names take 4 lines in the sidebar; a missing group's heading says "Page not found" while its tab says "Group not found"; on desktop the toast is centred on the window, not the main column; the bold "1,000" Amount placeholder looks like a value; on a Paid by error every pill gets a red ring. The phone calendar reaching the screen edges is on purpose (`DatePicker`).

## Things learned the hard way

- After a token change in `globals.css`, move `.next/cache/turbopack` aside before `build`, or E2E and screenshots use the old CSS.
- Next 16 `cacheComponents` keeps left pages mounted in `<Activity>`, so component state survives Back.
- Running `next dev` with a SQLite file inside the repo causes a reload loop (the file watcher sees DB writes).
- `/work` and `/open-pr` can only be started by the user typing them.
