# claude/project-thread-sh0iff: a group with many expenses opens as a much smaller page

2026-12-24. No mockup: nothing visible changes.

## Decisions

- The user approved emptying the closed dialogs only. Details: `docs/decisions/forms-and-pages.md` › List dialogs are empty until opened.

## Next

- The hosting plan (deploy, backup, rate limit), in its own thread.
- Only if groups really reach many hundreds of expenses: show the newest 30 with "Show older". Tried in a scratch copy: 10 people × 200 expenses drops from about 820 to 547 KB. It hides older expenses from the browser's find, and with 20 × 500, 2 of 4 taps made while the page was still loading did not open the expense (cause not looked into).
- Not tested: a real phone, Safari.

## Lessons

- Node tests can't press a button, so a test file that reads what a lazy dialog holds mocks Modal with `lazy` off, and a separate file checks that the real one is empty.
