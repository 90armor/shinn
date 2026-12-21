# feat/neutral-look: neutral greys, black / white main button, round buttons, smaller name pills

2026-12-21. Mockup: https://claude.ai/artifact/WBzk4rpKqBqz8sq8SU1wsM

## Decisions

- The whole app goes neutral grey with a near-black / near-white main button and full-round buttons, like https://bencho.dev/ (user's reference), over teal, over pure black and white (harsh) and over charcoal on beige (looked dirty). Details: `docs/decisions/ui.md` › Neutral palette, round buttons, smaller name pills.
- The secondary button stays borderless with a stronger grey fill (user's choice, over an outline).
- Name pills (Paid by, Shared by) are 36px tall with a 44px hit area (user asked for smaller pills).
- A dialog's ✕ sits in its corner, and focus starts on the title (the Drawer: its panel), not on the ✕ (user report). Details: `docs/decisions/ui.md` › Dialog ✕ in the corner, focus on the title.

## Lessons

- With full-round buttons, a button that holds only an icon needs `size="icon"`; the text sizes' padding turns it into an oval.
