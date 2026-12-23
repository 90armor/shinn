# claude/project-thread-5clji6: tapping a member shows why they owe

2026-12-23. Mockup: https://claude.ai/artifact/VXNsRAvN9ZeaCqEJQL8MtQ, section 1. HANDOFF.md › Next › "Review, priority 3", second item.

## Decisions

- The user OKed the detail view over the rename form as what a row opens. Details: `docs/decisions/groups-members.md` › Why a member owes.

## Next

- A sample group on Home (decision 27 had chosen none). The user now wants both the three steps and the example, in one place that swaps by hand and by itself when nobody touches it (2026-12-23). Claude advised swapping by itself once, not for ever (WCAG 2.2.2). A mockup to try comes first, then its own PR.
- Then "Who are you?" / "You owe…" (outside the v1 scope: README › v1 Scope first). The member detail can be what "You owe…" opens.
- Not tested: a real phone, Safari, a screen reader.

## Lessons

- `pkill -f "port 3100"` does not stop `next start`: its process is renamed `next-server`. An old server left running over a new build fails in odd ways (500s, pages that never hydrate). Find it by its folder: `readlink /proc/<pid>/cwd`.
