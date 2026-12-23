# claude/project-thread-varg4g: a group asks "Who are you?" and shows what you owe

2026-12-23. Mockup: https://claude.ai/artifact/8VzLAtKY5cAxDSvTjpwVJw. HANDOFF.md › Next › "Review, priority 2", item 6.

## Decisions

- The user chose the members' names shown in the page, over a pop-up and over one row that opens a list. It is feature 10 of the v1 scope. Details: `docs/decisions/groups-members.md` › Who are you.

## Next

- The three suggestion groups the user started on 2026-12-23 (removals, Home example and why a member owes, who are you) are done.
- Ideas that build on it, not asked for: "You owe" on Home's group rows, and Paid by already set to you in Add expense.
- Not tested: a real phone, Safari, a screen reader, Messenger's or Viber's own browser (each keeps its own answer).

## Lessons

- A card that changes size under a finger needs `useRepeatTap` on what replaces it, and on what then lies under it. An E2E for it must first check which button is at that point, before and after the first tap, or it passes with no guard. "It can't come under a finger" was wrong twice here: a dialog's ✕ closed over Hide, and in a short window a dialog's footer sat right below the card.
