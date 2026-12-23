# Scope and activity log decisions

Condensed (chore/condense-database-scope-decisions). Index and where to add entries: [docs/decisions.md](../decisions.md).

## v1 scope

### v1 scope: 10 features

In Phase 4 Shinn moves from a practice MVP (5 features) to a public hosted app. README › v1 Scope lists 10 features (7 at first) and stays the hard limit ("nothing beyond these"); CLAUDE.md and the code-reviewer agent point to it instead of "the 5 MVP features"; FEATURE_PATTERN and `src/features/README.md` drop "MVP" (FEATURE_PATTERN also says to keep only the layers a feature needs). Fixes and polish to the 10 features (phone layout, currency precision, page titles, 404/error pages, a System / Light / Dark theme choice remembered on this device, the UI redesign, restoring a deleted expense or group for 7 days, an About page) are in scope; README says so. Phase 5 added feature 8, Share summary: plain text for one expense or the who-pays-whom list, copied to the clipboard or, on a phone, sent through its share menu; no file download, no CSV, no whole-group export, so CSV export stays out of scope. And feature 9, Repeat an expense: a Repeat button lists the group's past expenses (one row per description, its newest copy in list order: newest date, then last added) and opens Add expense prefilled from the chosen one, dated today (the browser's today, as Add expense already does); no schedule, so recurring stays out of scope. Feature 10, See what you owe: a person picks their own name in a group, on their device only; it is not a login and nothing is sent to the server (user, 2026-12-23, from the outsider review; groups-members.md › Who are you). An optional per-person note (what they had) is part of feature 3, for exact amounts only: with equal or shares everyone's part follows from one total, so there is no per-person item to name. The redesign (sidebar, Get started, group page hero + tabs, phone layout with a menu and bottom sheets, restyled light and dark colours) is polish. UI stays English only. Out of scope: login, multi-currency/FX, recurring, notifications, receipt photos, CSV export, Burmese UI, partial/manual payment amounts. Hosting (deploy, backups, rate limits) gets its own plan. Earlier "in the MVP" notes in the decisions log (e.g. balance-settle.md) describe the MVP as built; each v1 PR supersedes the ones it changes. Why: chosen from a code review plus a browser walkthrough at 375px and 1280px: expense edit/delete, payment history + undo, share link + recent groups, phone layout for expenses and whole-unit MMK/KHR are needed for real use (a typo or a wrong "Mark as paid" is otherwise permanent, and a lost link loses the group); the user added expense date, unequal split (exact amounts, shares), rename + delete group, and an activity log; later the user moved dark mode from out of scope to polish (ui.md › Light and dark themes); on 2026-12-16 the user approved redesign mockups (light, dark, phone) after finding the old UI unclear about what to do next, and added features 8 and 9 and the note for an office-coffee use case (one person pays, exact split, paste the result into Viber/Messenger, repeat the same order on other days); note for exact amounts only and Repeat from any past expense were the user's choices. (chore/v1-scope; chore/english-readme-claude-md; chore/v1-dark-mode-scope; chore/v1-scope-redesign; feat/restore-expense; feat/restore-group; feat/about-page; claude/project-thread-lw8txf; claude/project-thread-varg4g)

## Activity log

### Activity table

The `Activity` table holds `groupId`, `kind`, `data` (JSON text) and `createdAt`; uuid v4 id; FK Restrict to Group; index `(groupId, createdAt)`. Kinds: `activityEntrySchema` (`src/features/activity/schema.ts`); every mutation has its own kind, except delete group, whose log goes with the group (groups-members.md › Rename and delete, Delete group). No "who". Why: there is no login. (feat/activity-log; feat/delete-group)

### Written in the same transaction

The services write the entry in the same transaction as the change: `createGroup` uses a nested create; `addMember`, `removeMember`, `addExpense` and `addSettlement` run in `$transaction`. A rejected change (VALIDATION, NOT_FOUND, CONFLICT, FK Restrict) rolls back and leaves no entry; tests check each. `recordActivity` takes a `Prisma.TransactionClient`, never the root client. It takes a typed entry (callers validated their own input), but `activityRow` re-checks it with `activityEntrySchema` and throws on a broken one (FEATURE_PATTERN › Layers notes this exception to "services take `input: unknown`"). Why: `recordActivity` can't be called outside a transaction by mistake, and a programmer bug rolls the change back as UNEXPECTED instead of storing an unreadable row. (feat/activity-log)

### removeMember reads the name first

`removeMember` reads the member's name (scoped by `groupId`) before the scoped `deleteMany`. The delete is still scoped and counted, and FK Restrict still decides "in use", so the earlier "one statement, no check-then-delete gap" guarantee (groups-members.md, Members; expenses.md, `removeMember` CONFLICT) holds for what is deleted; the read only adds the name. Why: the snapshot needs the name. (feat/activity-log)

### Snapshot data, text at render time

`data` is a snapshot taken at write time (names as they were, amount in minor units as a string). The text is built at render time (`describeActivity`), not stored. fix/currency-decimals migrated the `amount` inside `data` when it changed MMK/KHR to whole units (money.md › Migration `mmk_khr_whole_units`). Why: the amount is a string because bigint is not JSON; the text is built at render time so a change to money formatting applies to old entries. (feat/activity-log; fix/currency-decimals)

### Unreadable rows

Reads parse each row with `activityEntrySchema` (zod discriminated union). An unreadable row (bad JSON, unknown kind, wrong shape) becomes `entry: null`, is logged as `[activity] unreadable row <id>`, and shows as "A change was recorded"; the page still renders. A DB error is `UNEXPECTED` and the page throws, like the other lists. (feat/activity-log)

### Latest 20, relative times

The page shows the latest 20 (`ACTIVITY_LIST_LIMIT`), newest first (ties by id), below Members, with "Showing the latest 20 changes." when full; no pagination in v1. Times are relative (`formatRelativeTime` in `src/lib/time.ts`), and the exact instant is on `<time dateTime title>`. The page reads the clock with `new Date()` after `await connection()` and passes `now` to `ActivitySection`, which stays pure. Why: the page is rendered by the server in UTC, so a clock time would be wrong for viewers in Myanmar (UTC+6:30), and "5 min ago" is time-zone free; Cache Components requires `connection()` before timestamps (`node_modules/next/dist/docs/01-app/01-getting-started/08-caching.md` › Random values and timestamps). Limit: from 7 days on it shows the UTC date, which can be a day off near midnight. (feat/activity-log)

### No backfill

Groups created before this change start with an empty log. Why: there is no production data yet. (feat/activity-log)
