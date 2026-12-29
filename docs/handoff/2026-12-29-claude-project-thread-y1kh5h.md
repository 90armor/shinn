# claude/project-thread-y1kh5h: record part of a payment, and a payment changes only its own line

2026-12-29. PR 2 of a walkthrough of the live site. Mockup and plan approved in the thread.

## Decisions

- Part payments are in the v1 scope (README feature 5): "Paid only part of it…" under the lines, at most the line's amount; Mark as paid stays one press. Details: `docs/decisions/balance-settle.md` › Part payments.
- A payment, in part or in full, no longer reshuffles the other lines. Details: `docs/decisions/balance-settle.md` › A payment changes only its own line.

## Next

- The user tries it on the iPhone after the deploy: the number pad over the dialog, another line picked after typing, Burmese digits.
- PR 3 of the walkthrough, not started: "You owe" on Home's rows and a home-screen icon. An icon with a web manifest needs care: a home-screen app on iOS does not share Safari's storage, so one that starts at "/" could open an empty group list.
- Open: friends test, Burmese UI, a trial restore of a backup.

## Lessons

- `transfersAfterPayments` wants payments oldest first; `listSettlements` returns them newest first.
- A dialog whose opener goes on success must stay mounted (PartPaymentForm renders with no lines), or it is removed while open and cannot step back off its history entry.
- A form that keeps a draft while closed outlives the row it is about: tie the draft to what it was typed over (`draftKey`). Three review rounds each found another way for the amount to reach the wrong line.
