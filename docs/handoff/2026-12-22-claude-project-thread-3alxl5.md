# claude/project-thread-3alxl5: long payment lists fold to 3, Add expense stays at the bottom on phones

2026-12-22. Mockup: https://claude.ai/artifact/SLEory1ZgL7pBLXsK8KiVx. Fourth of 5 PRs for "groups 1 and 2".

## Decisions

- The user OKed the mockup and chose to fold from 5 payments, over from 4. Supersedes "equal halves" in decision 18. Details: `docs/decisions/ui.md` › Long payment list folds, Add expense in a phone bottom bar.

## Next

- PR 5: the phone's share menu (the link preview waits for the hosting plan).
- To check on a real iPhone: the bottom bar against Safari's toolbar and the home bar.

## Lessons

- Anything that hides a line or panel holding a Modal form must keep it rendered and show it when its dialog opens (`Tabs`, `FoldedList`); unmounting it loses a late error, and a dialog open inside a hidden parent blocks the page unseen.
