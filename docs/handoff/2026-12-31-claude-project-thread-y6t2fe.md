# claude/project-thread-y6t2fe: optional sign-in, the server part

2026-12-31. The first of two PRs. Mockups and plan approved in the thread.

## Decisions

- Optional sign-in with Google, only to keep the list of groups on every device; it is feature 11 of the v1 scope. Details: `docs/decisions/accounts.md`.

## Next

- The user makes the Google client and sets the two keys in Vercel (README › Hosting › Sign in with Google). Set them only when PR 2 is ready to merge: until then the About page still says there is no account.
- PR 2, approved as a mockup, start after this merges: Sign in in the sidebar, the phone's Menu and on Home, with a dialog that says what it does; the account's name with Sign out and Delete account; Home's "in your account"; sign out empties this device's list. On sign-in the device's groups go into the account (`addAccountGroups`), and the device's list stays the working copy, refilled from `listAccountGroups`. A changed "Who are you?" answer needs a service of its own. Sign out and delete are Server Actions. Home shows a message for `?signin=failed`. In Messenger's and Viber's browser say "open in Safari or Chrome". About page: accounts, name and email, who you are in each group, delete, and that backups can hold a deleted account for a while. "Never sent to the server" (README feature 10, `recentGroups.ts`, groups-members.md › Who are you) becomes untrue for someone signed in. README › Sign in with Google: take out "Not before the screens are in". The start link must be a plain `<a>`, not `next/link`, which would prefetch it.
- Not tried until PR 2 is on a phone: sign-in from the iPhone's home screen app.

- For the next fold: `docs/HANDOFF.md` still says 10 features and "not now: login".

## Lessons

- With `cacheComponents`, a GET route handler that returns before it reads the request is prerendered by `next build`, with the build's environment: `/api/account` said "off" for good, although the keys were there at run time. Unit tests pass. Call `await connection()` first and look for `ƒ` in the build's route list.
