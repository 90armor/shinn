# claude/project-thread-5eutvg: each person's share before saving, Shares starts at 1

2026-12-22. Mockup: https://claude.ai/artifact/1QyS7EvosLpwPeEKhS18Zi. Third of 5 PRs for "groups 1 and 2".

## Decisions

- The user OKed the mockup: the amount beside the section's name, both real amounts when it does not divide evenly, compact Shares rows starting at 1. Details: `docs/decisions/expense-split.md` › Each person's part before saving, › Shares starts at 1.

## Next

- PR 4: long groups (3 payments and "Show all"; Add expense stays at the bottom of a phone screen). Mockup first. PR 5: the phone's share menu.
- To check on a real phone: the "… left" line with the keyboard open, and typing a share over the 1 (Safari).

## Lessons

- A box that starts with a value needs its text selected on focus, or a tap and "2" gives "12".
- An `<output>` in a form loses its text on form reset; React resets the form after each action. Use `<p aria-live="polite">`.
