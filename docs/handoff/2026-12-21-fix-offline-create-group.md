# fix/offline-create-group: a failed connection keeps the Create group form too

2026-12-21. Follow-up of fix/offline-form (item 2 of the outsider UI/UX review: https://claude.ai/artifact/WG7bHWoAeBuyXdc4uuevCk).

## Decisions

- When the server created the group but its answer was lost, a retry creates a second one and the first stays unused (user's choice). Details: `docs/decisions/forms-and-pages.md` › Create group kept when the request fails.
- The connection errors are short and plain: "Connection problem. Try again. …" (user's choice, over a longer text that explained what may have been saved). The user prefers short, easy texts in the app.

## Next

- Item 2 is done. The review's items 3 (other people's changes don't show until a reload) and 4 (the toast covers Add expense on phones; the exact-amounts error is off screen) are next. With item 4, look at Create group too: its error is at the top, so on a phone with many names (14 at 375×667) it is off screen above the button.
