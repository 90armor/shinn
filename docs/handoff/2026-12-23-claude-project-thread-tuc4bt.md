# claude/project-thread-tuc4bt: length hints, "Step 1 of 2" and a doubled New group button removed

2026-12-23. Mockup: https://claude.ai/artifact/QY82tiACJ2adzBoZgAPahV. First of 2 PRs for HANDOFF.md › Next › "Review: things to cut".

## Decisions

- The user OKed cutting the length hints, "Step 1 of 2", and, on a device with no groups, the sidebar's note and Home's second New group button. Details: `docs/decisions/groups-members.md` › No step count on Create group, › No length hints, › Sidebar with no groups on this device; `docs/decisions/expenses.md` › Description says nothing about its limit.
- Kept, with the same OK: Repeat… beside Add expense (the daily coffee run is one tap from it) and the Theme choice in the sidebar (there is no settings page to move it to). Don't propose these two again.

## Next

- PR 2, design OKed (mockup, section 4), its own detailed plan first: Mark as paid saves on one press, without the dialog.
  - When a paid line goes, the next line's button moves to the same place. So no line's button, the pressed one included, takes a press while a save runs and for about 1 s after the lines change, also when a friend's change moved them. This needs state shared by the lines.
  - The toast names the payment ("Su paid Aung 30,000 MMK") with Undo. A toast with Undo stays 8 s (also Expense deleted and Group deleted; `docs/DESIGN_SYSTEM.md` and the toast tests say 4 s). A second payment's toast replaces the first one's Undo; Payments keeps its own.
  - A payment that was not saved says so in a red toast that stays until dismissed. Keyboard focus must not be lost with the line.
  - `FoldedList`'s code for a dialog in a folded line goes. `src/features/settlement/formState.ts` is a code zone.
- Then, one thread each: a sample group on Home and why a member owes; "Who are you?" / "You owe…" (outside the v1 scope: README › v1 Scope first).
