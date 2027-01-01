# claude/project-thread-0gbs8a: a retried Add expense is saved once

2027-01-01. Plan approved in the thread, after an outside production audit of `869f6ff` was checked against the source.

## Decisions

- Add expense sends an id for the new expense, so a retry after a lost answer saves it once. Supersedes the Add expense part of decision 40 (a warning in the message, over an id). Details: `docs/decisions/forms-and-pages.md` › A retried Add expense is saved once.

## Next

From the same audit. Advised, each needs the user's OK:

- `addSettlement` takes a payment from an old page when the only payment between the two was undone meanwhile: `newest` is then null and `lastPaymentId` is not compared. A test pins this ("records again after the payment the page had seen was undone") and changes with it.
- An error stays after its field is corrected, until the next submit (the sum in Exact amounts, a part payment's amount). The sign-in dialog says "only your name and email"; the Google account ID is stored too.
- The user tries a restore into a throwaway Turso database (README › Hosting › Backup says it was not tried).

Advised to leave for now: groups of someone whose session ended by itself go to the next person who signs in on that device; the group page's reads are not one snapshot (an expense deleted and its member removed between them shows the error page once); no "offline" note; migration checksums are stored but not compared.
