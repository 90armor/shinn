# fix/offline-form: a failed connection keeps the form and what was typed

2026-12-21. Item 2 of the outsider UI/UX review: https://claude.ai/artifact/WG7bHWoAeBuyXdc4uuevCk

## Decisions

- Every form on the group page keeps its values and shows an error when the request fails (user's choice, over only Add and Edit expense). Details: `docs/decisions/forms-and-pages.md` › Form kept when the request fails.
- When the server saved an expense but its answer was lost, a retry adds it twice; the message warns about it (user's choice, over an id sent with the form).
- Inputs without a border are the user's own choice; don't propose borders.

## Next

- Create group has the same loss offline: its own small PR. It must still post before JavaScript has loaded.
- Buttons: the user wants them improved, with classic black and white instead of the current primary colour if possible. Own PR, mockup first.
- Then the review's items 3 (other people's changes don't show until a reload) and 4 (the toast covers Add expense on phones; the exact-amounts error is off screen).
