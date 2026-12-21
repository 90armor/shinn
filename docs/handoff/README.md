# Handoff entries

One file per finished feature or fix PR, so parallel PRs never edit the same lines of `docs/HANDOFF.md` (28 of the 30 PRs before #99 changed that file, and parallel ones conflicted there). Read `docs/HANDOFF.md` first, then these entries, newest first.

## Adding an entry

- In the same PR as the work, add `docs/handoff/<YYYY-MM-DD>-<branch>.md`, the branch with `/` as `-` (for example `2026-12-21-chore-handoff-entries.md`). Never edit another PR's entry, and do not edit `docs/HANDOFF.md`.
- The PR number is not known yet, so the entry names the branch. Decisions carry no number: numbers are given when they are folded in.
- Write only what the repo does not already say, in the user's words where they chose something. Leave out a section with nothing in it.

```markdown
# <branch>: <one line on what it does>

<YYYY-MM-DD>. Plan or mockup: <link, if any>.

## Decisions

- <what the user chose, and over what>. Details: `docs/decisions/<area>.md` › <section>.

## Next

- <what comes next, or what is still open from this work>

## Lessons

- <something learned the hard way>
```

## Folding

When there are about 10 entries, or before a new account takes over, a `chore/fold-handoff` PR, made while no other PR is open:

1. Moves each decision into HANDOFF.md › Confirmed decisions with the next number, each lesson into › Things learned the hard way, and replaces › Next with the newest state.
2. Adds the merged PRs to HANDOFF.md › Merged PRs from `gh pr list --state merged`.
3. Deletes the folded entry files. This README stays.
