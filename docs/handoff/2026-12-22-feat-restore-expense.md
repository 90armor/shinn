# feat/restore-expense: a deleted expense can be restored for 7 days

2026-12-22. Item 5 of the outsider UI/UX review (https://claude.ai/artifact/WG7bHWoAeBuyXdc4uuevCk), first of three PRs (then feat/restore-group, feat/about-page). The plan is in the PR body of feat/restore-expense (and in the project files as item5-plan.md).

## Decisions

- Keep deleted things 7 days (user, 2026-12-22). Restore from the toast's Undo or from "Deleted in the last 7 days" in Expenses. Details: `docs/decisions/expenses.md` › Restore a deleted expense.
- Restore and the About page are added to the v1 scope (user said yes, 2026-12-22): one README line per PR.

## Next

- feat/restore-group: the same for a deleted group (a copy of every row in a `DeletedGroup` table; Restore from the group link).
- feat/about-page: the user chose an email address for contact; ask for the exact address.

## Lessons

- With the clock frozen in a test, activity entries share one createdAt and their order is random: move the clock between writes.
- Deleting a group's only expense switches the page to Get started, whose tabs open on Members.
