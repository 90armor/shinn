# fix/toast-leaves-on-open: a toast no longer covers the next form's button

2026-12-21. Item 4 of the outsider UI/UX review (https://claude.ai/artifact/WG7bHWoAeBuyXdc4uuevCk), first of two PRs.

## Decisions

- A dialog opening takes the toast away, with its Undo; toasts that say something failed stay (over clearing all). Details: `docs/decisions/ui.md` › A toast leaves when a dialog opens.

## Next

- Second PR, `fix/show-form-error`: Add expense, Edit expense and Create group scroll to their first error after a failed submit (plan approved).
- Not planned yet: "1,000 MMK left" while typing exact amounts.

## Lessons

- E2E: a toast leaves by itself after 4 s and Playwright waits 5 s, so a check that it is gone needs a short timeout.
