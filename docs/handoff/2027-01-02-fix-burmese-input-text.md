# fix/burmese-input-text: Burmese text is no longer cut in a field

2027-01-02. From Claude's try-out of the live site (phone and web size), plan approved in the thread.

## Decisions

- Su chose two of the four findings: this one, and sharing all expenses in Share summary. Left as they are: an expense's detail says "owes Aung" after Aung was paid back, and New group does not say to add yourself.

## Next

- Share summary › All expenses (`feat/share-all-expenses`), and a dialog's title and ✕ that stay in view on the web (`fix/dialog-header-stays`), both the user's choice, each its own PR.

## Lessons

- An `<input>` clips its text at the line's height, unlike other text. `text-base` alone (24px) is too low for Burmese: give a new bare `<input>` a taller `leading-*` (`fieldInputClassName` has it).
