# claude/project-thread-a5ihl0, PR 2: phone dialogs float, date picker is a card

2026-12-22. Mockup: https://claude.ai/artifact/ShTFiE1bYxWQtWYsckdTLW (board 7). Second of 3 PRs.

## Decisions

- Below `sm` a Modal floats 12px from the sides and the bottom, all corners round. Details: `docs/decisions/ui.md` › Sheet floats 12px from the edges.
- The calendar is a card 8px inside the sheet, not lined up with the fields, so days stay 44px at 360px. Details: `docs/decisions/expense-date.md` › Calendar is a card on a phone.

## Next

- PR 3 (boards 5 and 6): toast as a theme-coloured card with a status icon and ✕; sidebar 280px with the date under the name; Burmese group names no longer clipped.
