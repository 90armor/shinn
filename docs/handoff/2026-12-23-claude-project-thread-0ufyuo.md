# claude/project-thread-0ufyuo: Home's first visit shows an example group that swaps with the three steps

2026-12-23. Mockup: https://claude.ai/artifact/YBrhxGXXeXkQDQujQNyb2n. HANDOFF.md › Next › "Review, priority 2", item 8.

## Decisions

- The user wanted both the example and the three steps, swapping by hand and by themselves when nobody touches them; something compact over a segment, "not a feeling that it must be pressed"; and swapping by itself once, over for ever. This reverses decision 27's "no sample card". Details: `docs/decisions/groups-members.md` › Example group on Home's first visit.
- Kept, after the user saw both in the plan: scrolling the page with a finger on the card also stops the swap, and a reload swaps once more.

## Next

- "Who are you?" / "You owe…", in its own thread (outside the v1 scope: README › v1 Scope first). The member detail can be what "You owe…" opens.
- Not tested: a real phone, Safari, a screen reader.

## Lessons

- Playwright's `fullPage` screenshot, taken right after a scroll-snap row has scrolled, leaves the row halfway. A real resize or rotation does not. Make the viewport tall instead.
- `page.clock` does not drive IntersectionObserver or smooth scrolling: advance it inside a retried `expect`, and before checking that nothing moved, wait for an observer of the test's own, then count the page's `scrollTo` calls instead of waiting to see a move.
