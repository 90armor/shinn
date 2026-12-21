# fix/duplicate-payment: the same payment marked on two devices is recorded once

2026-12-21. From the outsider UI/UX review: https://claude.ai/artifact/WG7bHWoAeBuyXdc4uuevCk (item 1).

## Decisions

- Shinn stays an app for groups that share a link, used first with the user's own friends; opening it to the public is decided after that (user's choice, over a personal-use app).
- A page that has not seen the newest payment between two people can't mark that line as paid: nothing is saved, the page refreshes and a toast says "Not saved: …" (user's choice, over an alert in the form). An old page can still pay a debt that has since been paid to someone else. Details: `docs/decisions/balance-settle.md` › Same payment marked twice.

## Next

- The rest of the review's must-fix list for sharing with friends: a failed connection loses the Add expense form (2), other people's changes don't show until a reload (3), on phones the toast covers Add expense and the exact-amounts error is off screen (4).
- Before going public: privacy and contact text, and undoing a deleted group or expense (5).
