# claude/project-thread-jdki8y: phone dialogs stay above the keyboard, no focus ring round a tab after a tap

2026-12-24. Both found by the user on their iPhone, with Shinn added to the home screen.

## Decisions

- The user OKed both fixes in one PR. Details: `docs/decisions/ui.md` › Sheet stays above the phone's keyboard and › A tab's panel shows its focus ring only for the Tab key.
- The user runs their own copy on the Mac: the `runner` image in Docker, container `shinn`, `127.0.0.1:3200`, volume `shinn-data` (real data: never remove it), reached from the iPhone over Tailscale Serve (https).

## Next

- The user goes on testing on the iPhone (user, 2026-12-24) and sends what they find. Then about 3 people who have never seen Shinn.
- Not changed: a phone held sideways is wider than `sm`, so its dialog is not moved above the keyboard.
- Not tested: Android, a screen reader.

## Lessons

- To imitate Safari's focus in Chromium, cancel `mousedown` on the button and focus its panel; for the ring to show, the last input must be a key (`e2e/phoneKeyboard.spec.ts`).
