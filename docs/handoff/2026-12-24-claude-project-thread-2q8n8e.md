# claude/project-thread-2q8n8e: Edit expense says when the expense was changed meanwhile

2026-12-24. Item 1 of 4 the user picked from the list of what to do before hosting. Mockup: approved in the project thread (amber notice in the Edit expense form).

## Decisions

- The form stays open and is merged, over only a message; the notice says "changed since you opened it", over "someone else changed". Details: `docs/decisions/expenses.md` › Edit of an expense changed meanwhile.
- Deleting an expense that changed meanwhile is left unchecked (Restore covers 7 days).

## Next

- The user's other picks, one PR each, in this order: the activity log says what an edit changed (payer, split, date) and shows more than the latest 20; this device's group list drops the 11th group silently; a chore PR (fold these entries, a restore test that sometimes times out). The user tests on a real phone.
- Offered, not decided: recording a partial payment (outside the v1 scope).
- Not tested: a real phone, Safari, a screen reader.

## Lessons

- A form that posts one row per member never posts what it started from: compare what the values mean, not the raw lists.
- React resets only the form an action was sent from. A form closed and reopened (remounted) while its save is pending keeps its typed text, whatever the new defaults say: give it a new `key`.
- After a Server Action that both refreshes and returns a state, don't rely on the new props being there in the same render as the state (ExpenseItem waits for them).
