# claude/project-thread-302l3l: no server log error for a group with many expenses

2026-12-23. Found in a full test of the app as of the "Who are you?" PR.

## Decisions

- The user OKed the fix. Details: `docs/decisions/forms-and-pages.md` › Group page reads after connection().

## Next

- Suggested, not decided, best before hosting: the group page's HTML grows with expenses × members (30 × 5: 0.5 MB; 100 × 8: 1.4 MB; 200 × 10: 2.9 MB, 74 KB gzipped; 500 × 20: 11 MB). Possible cause, not measured: every expense row renders its own closed dialog with the expense's detail (each person's part); the edit form is rendered only after Edit is pressed.
- That full test also passed by hand in Firefox 162 and WebKitGTK 2.52 (Safari's engine, not Safari itself). Still not tested: a real phone, real Safari, Messenger's or Viber's own browser, a screen reader, Burmese names in the Mac's own font.

## Lessons

- Playwright's Firefox and WebKit downloads can be blocked in a cloud container. Firefox with geckodriver from conda-forge and Ubuntu's `webkit2gtk-driver` work there through plain WebDriver.
- Read the server's log after a manual test: this error never showed in the browser.
