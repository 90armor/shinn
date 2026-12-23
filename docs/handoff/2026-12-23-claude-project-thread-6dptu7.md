# claude/project-thread-6dptu7: Mark as paid saves on one press, without the confirm dialog

2026-12-23. Mockup: https://claude.ai/artifact/QY82tiACJ2adzBoZgAPahV, section 4. Second of 2 PRs for HANDOFF.md › Next › "Review: things to cut", so that group is done.

## Decisions

- One press saves; the toast names the payment and has Undo for 8 s. Details: `docs/decisions/balance-settle.md` › Mark as paid with one press; `docs/decisions/ui.md` › How long a toast stays.
- The user asked for protection against double taps too (over accepting the risk), and agreed to have it only on Mark paid and a toast's Undo, not on every button. Don't add it elsewhere without a reason like theirs: the button saves at once and can appear under a finger.
- Undo in the Payments tab still asks first: it was not part of the request.

## Next

- Started by the user on 2026-12-23, one thread each, every one with its own mockup and plan to OK: a sample group on Home (decision 27 chose no sample card, so show it first) and why a member owes; then "Who are you?" / "You owe…" (outside the v1 scope: README › v1 Scope first).
- `src/features/group/restore.test.ts` › "restores a group with thousands of rows" can pass its 5 s limit when other checks run beside it (it did twice in a small cloud container): raise its timeout in its own `fix/` PR.
- Not tested: a real phone, Safari, a screen reader.

## Lessons

- To test something that lasts a second, stop the page's time: `page.clock.install()` before the page loads, `pauseAt` a little later, then only `runFor` (`e2e/markPaid.spec.ts`). `install()` alone lets time run on. `resume()` before a reload.
- `locator.click()` waits while a button is `aria-disabled`; to show that a press is refused, use `page.mouse.click`. In E2E, mark a line paid with `markPaid` (helpers): a click near the last one counts as a double tap.
