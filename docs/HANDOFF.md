# Handoff

Read this first when you pick up Shinn in a new Claude account, project or thread. It holds what the repo alone does not tell you: decisions made in chat, work in progress, and how the user likes to work. Rules, scope and the phase checklist stay in `CLAUDE.md`, `README.md` and `docs/`; this file points to them and does not copy them.

**Keep it current, without editing this file:** a finished feature or fix adds one new entry file in `docs/handoff/` instead (format and folding: `docs/handoff/README.md`). Parallel PRs then never change the same lines here. After this file, read the entries in `docs/handoff/`, newest first: they hold everything newer than this file. A `chore/fold-handoff` PR moves them into this file from time to time.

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
- Order for every PR: plan → user's OK → code → checks → ask before push → ask before opening the PR. Merging: Claude merges a PR only when the user says "merge" for that PR, through `/merge`; a PR that touches a code zone the user merges (CLAUDE.md › Git Workflow › Merging).
- One implementation PR per thread. Keep design talk in its own thread.
- Warn the user before the context fills: say so when usage passes about 70%, or when the next task (a full `/work` PR with E2E and reviewers is roughly 100–150k tokens) could push past auto-compact. Suggest a fresh thread then.
- When working remotely on the user's Mac, keep it awake for the whole task.
- If another Claude session may be working in the `shinn` folder, ask first, then work in a git worktree at `../shinn-<name>` (`git worktree add --no-track -b <prefix>/<name> ../shinn-<name> origin/main`). A new worktree needs `npm ci` and `npm run db:generate`, and has no `.env` (the user copies it; never read it). `test:e2e` always uses port 3100, so never run E2E in two folders at once.

## UI redesign (Phase 5)

Started 2026-12-15 because the user did not like the old UI. Process: discuss → mockups → confirm → code, in small PRs, each with a plan the user approves first. Do not re-ask these decisions.

### Confirmed decisions

Numbered when folded in. Decisions newer than the last fold are in `docs/handoff/` entries.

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
32. Phone group page (2026-12-21, UI polish PR 2, audit items 2, 3, 7, 8, 14; mockups https://claude.ai/artifact/8XEGwG55VqkWmdHKgaqeAm, 90Armor account): the group tabs are **underline tabs** (user's pick A+B): the open tab ink and semibold with a 2px teal bar, one thin line under the row, counts in quiet round `bg-field` badges (open tab's number ink and bold, never teal: user found it too loud); below `sm` they spread across the width and slide sideways under about 360px. Segments stay for form choices (Currency, Split, Theme); supersedes the tab parts of decisions 14 and 15. Under 360px the hero's Add expense is full width with Repeat… under it. Who-pays-whom names wrap and are never cut with "…" (supersedes decision 23's truncation); "Paid by Su · split 4 ways" breaks only after the "·"; no line under the last row of the Get started and who-pays-whom lists. Details: `docs/decisions/ui.md` › Phone group page polish.
33. Lists polish (2026-12-21, UI polish PR 3, audit items 5, 9, 15, 16; same mockups): Activity and Payments sit under day headings like Expenses, by the browser's day; an Activity row's time keeps its own right column on the first line; the Payments Undo button shows "↶ Undo" at every width (supersedes decision 29's icon alone below sm); Members and Expense detail initials are tinted like Who pays whom (owes clay, gets back green, settled grey; the payer green in Expense detail); a long group name in the sidebar and home list stops at 2 lines with "…" (full name on hover) and its time sits on the first line. The Create group name placeholder is not in this PR (the compact Theme/Currency thread has it). Details: `docs/decisions/ui.md` › Lists polish.
34. Compact Theme and Currency (2026-12-21, user: they took too much room; mockup https://claude.ai/artifact/Y3bWVsouHALBHV8At7d561, 90Armor account): both are `SegmentedControl size="small"`: the bar is only as wide as its segments (36px segments in a 44px bar, each hit area the bar's full height; icon segments 44px wide). Theme puts the word on the bar's line (`layout="inline"`); Currency sits at the right end of its row. The user weighed a dropdown so new currencies need no UI change, and chose the segment for now (one tap, and no new currency is planned); revisit if more currencies come. Create group's Group name placeholder is "Enter a group name" (not the "Trip to Bagan" example). Details: `docs/decisions/ui.md` › Compact Theme and Currency.
35. Forms polish (2026-12-21, UI polish PR 4, audit items 6, 12, 13; same mockups): Edit group shows the currency under the name as a read-only row with a padlock and "Set when the group was made. It can't change." (decision 7). The Amount placeholder is "0" / "0.00" in normal weight, still muted grey (the mockup's lighter grey is about 3:1, too faint). A Paid by or Shared by error turns the legend red over one message; the pills get no red ring. Details: `docs/decisions/ui.md` › Forms polish.
36. 404 and toast polish (2026-12-21, UI polish PR 5, audit items 10, 11; same mockups): a missing group link says "Group not found" in the heading and the tab (its own `groups/[id]/not-found.tsx`); other bad addresses say "Page not found" in both. On desktop the toast centres on the main column (right of the sidebar), still on the window inside a dialog. Details: `docs/decisions/ui.md` › 404 and toast polish.
37. Handoff entries (2026-12-21, #100): a finished PR adds its own file in `docs/handoff/`; only a fold PR edits this file. Details: `docs/decisions/claude-workflow.md` › Handoff entries.
38. Who Shinn is for (2026-12-21, user): it stays an app for groups that share a link, over a personal-use app. It is used first with the user's own friends; opening it to the public is decided after that.
39. Same payment marked twice (2026-12-21, #101): a page that has not seen the newest payment between two people can't mark that line as paid: nothing is saved, the page refreshes and a toast says "Not saved: …" (user, over an alert in the form). An old page can still pay a debt that has since been paid to someone else. Details: `docs/decisions/balance-settle.md` › Same payment marked twice.
40. Forms offline (2026-12-21, #102, #103): every form on the group page, and Create group, keeps what was typed and shows an error when the request fails (user, over only Add and Edit expense). If the server saved but its answer was lost, a retry adds a second expense (the message warns about it) or a second group (the first stays unused): user's choice, over an id sent with the form. Details: `docs/decisions/forms-and-pages.md` › Form kept when the request fails, › Create group kept when the request fails.
41. Texts in the app are short and plain (2026-12-21, user): "Connection problem. Try again. …" over a longer text that explained what may have been saved.
42. Inputs have no border (user's own choice; confirmed 2026-12-21 after the outsider review asked for one). Don't propose borders.
43. Neutral look (2026-12-21, #104; mockup https://claude.ai/artifact/WBzk4rpKqBqz8sq8SU1wsM): neutral grey everywhere with a near-black / near-white main button and full-round buttons, like https://bencho.dev/ (user's reference), over teal, pure black and white (harsh) and charcoal on beige (looked dirty). The secondary button stays borderless with a stronger grey fill (user, over an outline). Name pills are 36px tall with a 44px hit area. A dialog's ✕ sits in its corner and focus starts on the title. Supersedes the teal and the colour values in decisions 12, 15, 26, 30 and 32. Details: `docs/decisions/ui.md` › Neutral palette, round buttons, smaller name pills, › Dialog ✕ in the corner, focus on the title.
44. Leaving a page closes its open dialog, like the ✕ (2026-12-21, #105, over opening it again on return). Details: `docs/decisions/forms-and-pages.md` › A dialog closes when its page is left.
45. Other people's changes (2026-12-21, #106): an open group page asks every 15 s and when the tab is shown again (over only when it is shown again), with a Server Action (over a POST route). The jump to Expenses on a friend's very first expense is accepted. Details: `docs/decisions/groups-members.md` › Other people's changes on an open group page.
46. Toasts and dialogs (2026-12-21, #107): a dialog opening takes the toast away, with its Undo; toasts that say something failed stay (over clearing all). Details: `docs/decisions/ui.md` › A toast leaves when a dialog opens.
47. A failed form scrolls to its first error, without moving focus (2026-12-21, #108). Details: `docs/decisions/forms-and-pages.md` › A failed form scrolls to its error.
48. Deleted things are kept 7 days (2026-12-22, user; #109, #111): an expense comes back from the toast's Undo or "Deleted in the last 7 days" in Expenses; a group from the toast's Undo or its link ("This group was deleted", Restore group). Restore and the About page were added to the v1 scope (user said yes). Details: `docs/decisions/expenses.md` › Restore a deleted expense, `docs/decisions/groups-members.md` › Restore a deleted group.
49. mysql2 override (2026-12-22, user, #110): `overrides.prisma.mysql2 = 3.25.0`, for an advisory that failed `audit` on every PR. Details: `docs/decisions/security.md` › Audit, mysql2.
50. About page (2026-12-22, #112): contact is an email address shown on the page (user, over a Telegram or GitHub link). Details: `docs/decisions/ui.md` › About page.

### Merged PRs

| PR   | What                                                                                                      |
| ---- | --------------------------------------------------------------------------------------------------------- |
| #63  | v1 scope grows to 9 features (Share summary, Repeat, per-person note)                                     |
| #64  | Sidebar with this device's groups, Menu drawer on phones                                                  |
| #65  | Borderless field styles, field and segment tokens, cool-grey dark palette, SegmentedControl for currency  |
| #66  | Create group as settings-style rows with member chips; members saved with the group                       |
| #67  | Get started card on a new group, member count in the header                                               |
| #68  | Fix: Balance shows the debt a payment leaves after its expense is deleted                                 |
| #69  | Group page who-pays-whom card and Expenses / Members / Payments / Activity tabs                           |
| #71  | Phone layout: bottom sheets that close on a swipe down, one-row tabs, full-width main actions             |
| #72  | Dark colours: soft-fill secondary buttons, field hover and open-group fills, mockup selected-tab outline  |
| #73  | Per-person note on exact-amount splits, shown in the Expenses list                                        |
| #74  | Share summary: newest expense or who pays whom as plain text, with Copy text                              |
| #75  | Repeat an expense: Repeat… lists one row per description, opens Add expense filled in, dated today        |
| #76  | Theme choice as an icon segmented bar at the bottom of the sidebar and phone Menu                         |
| #77  | Selected segment and open tab without an outline (fill, stronger shadow, bold text)                       |
| #78  | Group last-updated time or day in the sidebar and home lists, last updated first                          |
| #79  | Group header: Summary, Copy link and Edit icons, total spent, phone "‹ Groups" + "⋯" bar                  |
| #80  | Who-pays-whom rows: initials A → B, a right-aligned 65,000 MMK column, a short Paid button on phones      |
| #81  | Expenses under date headings with short rows, and an Expense detail view with who owes what, Edit, Delete |
| #82  | Members tab rows as one button: initials, In N of M expenses, gets back / owes, Edit member dialog        |
| #83  | Add expense form: Amount beside Date, Paid by and Shared by as teal pills, a one-row Split bar            |
| #84  | Home page Your groups list with each group's summary and status, and a first-visit welcome                |
| #85  | Toasts after every save (Undo on Payment marked), group page skeleton, new 404 page, icon buttons with ✕  |
| #86  | Members and Payments show the amount bold and right-aligned, like Expenses                                |
| #87  | Calendar with Today and round arrows in its header, a Split bar that fits its words, round ✕ buttons      |
| #88  | Member removal names the payment when only a payment is left                                              |
| #90  | Playwright MCP for browser checks of UI changes, local dev server only                                    |
| #91  | Chip × tap areas no longer overlap when chips wrap onto more lines                                        |
| #92  | Money reads amount first (4,625 MMK) everywhere, and Expense detail's gets back shows the currency        |
| #94  | Underline group tabs with count badges, and the group page fits a 320px phone                             |
| #95  | Activity and Payments under day headings, Undo with its word, tinted initials, long names stop at 2 lines |
| #96  | Compact Theme and Currency segments, and Group name placeholder says what to type                         |
| #97  | Edit group shows the currency read-only, Amount placeholder is a plain 0, pill errors mark the label      |
| #98  | A missing group's 404 says Group not found like its tab; desktop toasts centre on the main column         |
| #99  | Claude may merge a PR when the user says merge, through `/merge` and a guard check against GitHub         |
| #100 | Handoff news goes in one docs/handoff/ file per PR, so parallel PRs stop conflicting here                 |
| #101 | The same payment marked on two devices is recorded once, and an old page says it was not saved            |
| #102 | A failed connection keeps the group page forms open with what was typed                                   |
| #103 | A failed connection keeps the Create group form too; shorter connection errors                            |
| #104 | Neutral black and white look, round buttons, smaller name pills, a cornered dialog close                  |
| #105 | A dialog closes when its page is left, so the app can be used after deleting a group                      |
| #106 | An open group page shows what others change without a reload                                              |
| #107 | A toast leaves when a dialog opens, so it no longer covers the dialog's button                            |
| #108 | A failed form scrolls to its error                                                                        |
| #109 | A deleted expense can be restored for 7 days                                                              |
| #110 | mysql2 override to 3.25.0 so the audit job passes                                                         |
| #111 | A deleted group can be restored for 7 days, from its toast or its link                                    |
| #112 | About page: what is stored, who can see it, what a delete does, contact                                   |

Later PRs: `gh pr list --state merged`, and their `docs/handoff/` entries.

### Next

State on 2026-12-22, after #112. Newer items: the newest `docs/handoff/` entries.

Done: the UI redesign, the UI polish series, and all five must-fix items of the outsider UI/UX review (2026-12-21, https://claude.ai/artifact/WG7bHWoAeBuyXdc4uuevCk). No PR is in progress. (The phone calendar reaching the screen edges is on purpose: `DatePicker`.) The lists below are open items, not approved work: ask the user which one comes next, then plan it.

#### Before going public

- The user decides whether and when Shinn opens to the public (decision 38).
- Hosting has its own plan, not written yet: deploy, backups, rate limits (README › v1 Scope). It must also update the About page: who hosts, logs, backups (`docs/decisions/ui.md` › About page).
- Not tested yet: a real iPhone (Safari) and Android phone, forms with the phone keyboard open, a screen reader, Firefox.
- The review suggests watching about 3 people who have never seen Shinn use it.

#### Small follow-ups, suggested and not decided

- An About link in the group page's ⋯ menu: on a phone an open group page has no Menu, so About is behind "‹ Groups".
- A Copy link button in the delete-group confirmation: after the toast, only the link leads back to a deleted group.
- "1,000 MMK left" while typing exact amounts (review item 4; the other parts are done).
- Add `src/lib/retention.ts` to `.github/CODEOWNERS`? It holds the 7-day rule. `.github/` is a code zone, so the user merges that PR.
- The slide-up animation of the phone sheets (decision 14: later).

#### Review, priority 2: to feel like a public app

Checked against the code on 2026-12-22; the numbers are the review's. Item 7 (borders on inputs) is left out: decision 42.

- 6: no "me". Ask once "Who are you?", keep it on this device, and show "You owe 33,334 MMK" at the top. It is a new feature outside the v1 scope, so the user must add it to README › v1 Scope first.
- 8: Home has only words: show a sample group or a demo (the user chose no sample card in decision 27, so ask again). "MMK, USD and more" means only KHR more: write "MMK, USD, KHR".
- 9: on phones the button says "Paid", which reads as already paid; the review suggests "Mark paid". "Paid" was the user's choice (decision 23).
- 10: sharing is copy-only: open the phone's share menu, and add a preview image and text for links in chats. (The review's `?created=1` point is already handled: the page drops it from the address bar.)
- 11: amounts: add the thousands commas while typing, accept Burmese digits, and show each person's part before saving ("45,000 MMK each").
- 12: with many people the group page is long: show about 3 payments and "Show all", and keep Add expense at the bottom of the screen.

#### Review, priority 3: small

- Create group: the Group name error stays red while it is being corrected.
- Tapping a member opens the rename form; people may rather want to see why they owe that amount.
- "Type a name, press Enter" is unclear on a phone: add a small Add button.
- Split by shares starts with empty boxes: start each person at 1.
- "Shinn works out the fewest payments" is not always true (the method is greedy): "fewer payments" is.

#### Review: things to cut

Each needs the user's word; the user chose some of them earlier.

- "Up to 60 / 100 / 40 characters" hints: show them only near the limit.
- "Step 1 of 2" on Create group: there is no "Step 2".
- Desktop Home with no groups has both New group (sidebar) and Create a group: keep one.
- "Groups opened on this device…" in the sidebar when there are no groups yet.
- Repeat… beside Add expense: move it into the Add expense form (decision 18 put it there).
- The Mark as paid confirmation: the toast already has Undo.
- The Theme choice always in the sidebar (decision 19).

Not now, says the review: login, multi-currency, receipt photos, recurring expenses, notifications, charts (all but charts are also listed as out of scope in the README).

## Things learned the hard way

New lessons go in a `docs/handoff/` entry until the next fold.

- After a token change in `globals.css`, move `.next/cache/turbopack` aside before `build`, or E2E and screenshots use the old CSS.
- Next 16 `cacheComponents` keeps left pages mounted in `<Activity>`, so component state survives Back.
- Running `next dev` with a SQLite file inside the repo causes a reload loop (the file watcher sees DB writes).
- `/work` and `/open-pr` can only be started by the user typing them. `/merge` has no such limit: in a project thread the user's "merge" message starts it.
- E2E after an in-app navigation: `getByLabel` and `locator` also match the page that was left (it stays in the document, hidden); `getByRole` does not. After a navigation, click something: a visible heading doesn't show that the page is blocked.
- The same `cacheComponents` pages re-run their effects when shown again: an effect-only component that leaves the page must be reset when the page is hidden, or it leaves again on return.
- E2E: the group page sends a timed Server Action. Count or hold saves with `countServerActions` or `isServerAction` (e2e/helpers.ts), which leave it out. `page.clock.install()` + `runFor` moves the 15 s without waiting.
- E2E: a toast leaves by itself after 4 s and Playwright waits 5 s, so a check that it is gone needs a short timeout.
- `toBeInViewport()` passes when one pixel shows; use `{ ratio: 1 }` for "can be read".
- With the clock frozen in a test, activity entries share one createdAt and their order is random: move the clock between writes.
- Deleting a group's only expense switches the page to Get started, whose tabs open on Members.
- With full-round buttons, a button that holds only an icon needs `size="icon"`; the text sizes' padding turns it into an oval.
- An `audit` failure on a PR that changes no package is almost always a new advisory: check `main` and the advisory date before reading the diff.
