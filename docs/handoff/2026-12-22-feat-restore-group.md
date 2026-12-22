# feat/restore-group: a deleted group can be restored for 7 days

2026-12-22. Item 5 of the outsider UI/UX review (https://claude.ai/artifact/WG7bHWoAeBuyXdc4uuevCk), second of three PRs (after feat/restore-expense, before feat/about-page). The plan is in the project files as item5-plan.md.

## Decisions

- A deleted group's link shows "This group was deleted" with Restore group for 7 days (user, 2026-12-22: 7 days). Details: `docs/decisions/groups-members.md` › Restore a deleted group.

## Next

- feat/about-page: the user chose an email address for contact; ask for the exact address.

## Lessons

- Next (`cacheComponents`) shows a page that was left again with its state and re-runs its effects: an effect-only component that leaves the page must be reset when the page is hidden, or it leaves again on return.
