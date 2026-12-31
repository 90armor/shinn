# claude/project-thread-y6t2fe (second PR): sign-in screens and syncing

2026-12-31. Built to the mockup approved with the plan; finishes what `2026-12-31-claude-project-thread-y6t2fe.md` lists under Next.

## Decisions

- As the mockup: Sign in in the sidebar, the Menu and Home; signing out empties this device's list. Added while building: delete account asks once more and keeps the list on this device; a device remembers 500 groups, as an account does (the plan said 100). Details: `docs/decisions/accounts.md` › The device's list is the working copy, Leaving an account.

## Next

- The Google client exists and is In production (user, 2026-12-31). The user sets the two keys in Vercel (README › Hosting › Sign in with Google) just before this merges: the merge's deploy then has them. With no keys nothing about signing in shows, except on the About page.
- To try with the real Google: Safari and the home screen app on the iPhone, a second device, and a link opened inside Messenger and Viber (the hint to use Safari or Chrome).

## Lessons

- `e2e/bottomNav.spec.ts` "each tab is a screen" fails now and then with two workers, also on main before this PR (4 of 6 runs): the bar's title is still there after the scroll to the top. Not looked into.
- An action of `useActionState` whose success removes the component that made it (signed out: the account's row goes) needs its follow-up in a child's effect, as `LeaveDeletedGroup` and `LeaveAccount` do.
