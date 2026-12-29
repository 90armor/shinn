# claude/project-thread-001mr3: Back closes a dialog, amount before the note, Paid by starts on you

2026-12-29. PR 1 of a walkthrough of the live site. Mockup and plan approved in the thread.

## Decisions

- Back closes every dialog and the phone Menu, over only Add expense. Details: `docs/decisions/forms-and-pages.md` › Back closes a dialog.
- Exact amounts: the amount first, then the note. Details: `docs/decisions/expense-split.md` › Amount before the note in an exact row.
- Paid by starts on the "Who are you?" person. Details: `docs/decisions/expenses.md` › Paid by starts on you.

## Next

- The user tries it on the iPhone after the deploy: Back and the edge swipe with Add expense open, then again to leave. Also Android Chrome, Messenger and Viber.
- The rest of the review, not approved: partial payment (outside the v1 scope), "You owe" on Home's rows, a home-screen icon, Burmese UI. Its advice: 2 or 3 friends try the app first.

## Lessons

- React misses `onChange` on a radio that was checked before the form's reset and is picked again: read it with `onClick`, which the arrow keys fire too.
- A new `defaultValue` does not check a radio already on the page; the group needs a new `key`.
- `popstate` listeners on `window` run in the order they were added, `capture` or not. To come before Next, add yours in `src/instrumentation-client.ts`.
- After closing a dialog, E2E waits with `steppedBack` before `goto`, `reload`, a scroll or a clock jump. To find a missing one, delay `history.back()` in `backButton.ts` by about 12 ms for one run.
- A cloud container's Chromium may not match the repo's Playwright version: run E2E with a scratch config outside the repo that sets `launchOptions.executablePath`.
