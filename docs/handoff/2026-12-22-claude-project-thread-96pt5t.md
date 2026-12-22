# claude/project-thread-96pt5t: thousands commas while typing an amount, Burmese digits accepted

2026-12-22. Second of 5 PRs for "groups 1 and 2" (first: claude/project-thread-gehlmx).

## Decisions

- Commas appear while typing; an oddly placed comma ("12,50") is never dropped; Ctrl+Z is off in a rewritten field (user OKed the plan). Details: `docs/decisions/expenses.md` › Commas while typing an amount, › Undo is off in a rewritten amount.
- Burmese digits count as 0-9 in amounts and shares. Details: `docs/decisions/money.md` › parseAmount is strict, `docs/decisions/expense-split.md` › Burmese digits in a share.

## Next

- PR 3: each person's part and "1,000 MMK left" before saving; Shares starts at 1. Mockup first. Read the amount fields with `onInput`, not `onChange`: React may not fire `onChange` for a key that `amountTyping.ts` rewrote.
- PR 4: long groups. PR 5: the phone's share menu.
- To check on a real phone: a Burmese keyboard, and Safari (only Chromium is tested).
- Amount on a 320px phone cuts 1,000,000 by 3px (it scrolls); a layout change was not made.

## Lessons

- An input's `clientWidth` in Chromium already leaves out its padding. Subtracting the padding again makes fields look too narrow.
