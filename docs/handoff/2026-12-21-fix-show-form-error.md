# fix/show-form-error: a failed form scrolls to its error

2026-12-21. Item 4 of the outsider UI/UX review (https://claude.ai/artifact/WG7bHWoAeBuyXdc4uuevCk), second of two PRs.

## Decisions

- Scroll to the first error, without moving focus. Details: `docs/decisions/forms-and-pages.md` › A failed form scrolls to its error.

## Next

- Try it on a real phone with the keyboard open.
- Item 5 of the review, before going public: privacy and contact text, getting deleted groups and expenses back.
- Not planned yet: "1,000 MMK left" while typing exact amounts.

## Lessons

- `toBeInViewport()` passes when one pixel shows; use `{ ratio: 1 }` for "can be read".
