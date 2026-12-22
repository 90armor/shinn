# claude/project-thread-lw8txf: the group link and the summary open the phone's share menu

2026-12-22. Last of 5 PRs for "groups 1 and 2".

## Decisions

- The user chose a share icon beside the copy icon in the Share link field, over a separate "Share link…" button. Details: `docs/decisions/groups-members.md` › Phone share menu.

## Next

- After hosting (https): try both share buttons on a real iPhone and Android phone, into Viber and Messenger. Over plain http on the Mac's address they do not show.
- The link preview (text and image) goes with the hosting plan: the image needs the site's real address.

## Lessons

- A toast shows 100 ms after it is asked for, so "no toast" straight after a click proves nothing in E2E: record the call that would lead to it (`e2e/phoneShare.spec.ts` records clipboard writes).
- A button inside a labelled field must not repeat the label in its name, or `getByLabel` finds both.
