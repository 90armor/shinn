# fix/show-others-changes: an open group page shows what others change

2026-12-21. Item 3 of the outsider UI/UX review (https://claude.ai/artifact/WG7bHWoAeBuyXdc4uuevCk).

## Decisions

- Ask every 15 s and when the tab is shown again (over only when it is shown again), with a Server Action (over a POST route). The jump to Expenses on a friend's very first expense is accepted. Details: `docs/decisions/groups-members.md` › Other people's changes on an open group page.

## Next

- Item 4 of the review: the toast covers Add expense on phones; the exact-amounts error and Create group's error with many names are off screen.

## Lessons

- E2E: the group page sends a timed Server Action. `countServerActions` leaves it out (`isGroupCheck`); a test that counts requests in another way must too. `page.clock.install()` + `runFor` moves the 15 s without waiting.
