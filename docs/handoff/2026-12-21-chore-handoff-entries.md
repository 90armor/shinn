# chore/handoff-entries: handoff news goes in one file per PR

2026-12-21. Plan: https://claude.ai/artifact/R9TtnJkD9iFsxQCQJFSsLS (PR 2 of the "Claude merges PRs" plan; PR 1 was #99).

## Decisions

- A finished PR adds an entry file in `docs/handoff/` instead of editing `docs/HANDOFF.md`, so parallel PRs stop conflicting there. Decisions in entries have no number until a fold PR moves them into HANDOFF.md. Details: `docs/decisions/claude-workflow.md` › Handoff entries.

## Next

- The "Claude merges PRs" plan is done (#99 and this PR). Ask the user what comes next.
- Fold the entries into HANDOFF.md (`docs/handoff/README.md` › Folding) once there are about 10.
