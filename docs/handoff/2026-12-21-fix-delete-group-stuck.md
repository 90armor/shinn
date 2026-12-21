# fix/delete-group-stuck: after deleting a group, the home page can be used again

2026-12-21. Found while planning item 3 of the outsider UI/UX review.

## Decisions

- Leaving a page closes its open dialog, like the ✕ (over opening it again on return). Details: `docs/decisions/forms-and-pages.md` › A dialog closes when its page is left.

## Next

- Item 3 of the review (other people's changes don't show until a reload): plan approved 2026-12-21, on branch fix/show-others-changes. Then item 4.

## Lessons

- E2E after an in-app navigation: `getByLabel` and `locator` also match the page that was left (it stays in the document, hidden); `getByRole` does not. After a navigation, click something: a visible heading doesn't show that the page is blocked.
