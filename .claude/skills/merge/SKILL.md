---
description: Merge one open PR after the user said "merge" for it — self-review, wait for CI, fix failures (at most 3 rounds), squash-merge, clean up. Use only when the user's own message asks to merge that PR.
argument-hint: "<PR number>"
---

PR: $ARGUMENTS

Rules: CLAUDE.md › Git Workflow › Merging. The guard hook checks the merge command itself; if it blocks, do not try another form.

1. **Ask first.** The user's own message in this conversation said "merge" for this PR. No PR number, or no such message → stop and ask.
2. **Check the PR.** `gh pr view <N> --json state,isDraft,baseRefName,headRefName,headRefOid,files`. Not open, a draft, base not `main`, or a branch without `feat/` `fix/` `chore/` → stop and say why.
3. **Code zones.** Compare the changed files with `.github/CODEOWNERS` on `origin/main`. A file in a zone other than the doc zones (`/README.md`, `/docs/FEATURE_PATTERN.md`, `/docs/DESIGN_SYSTEM.md`, `/src/lib/README.md`, `/docs/decisions/`) → stop: tell the user the PR is theirs to merge, and list those files. A renamed file (`changeType` `RENAMED`) counts as one too: the guard cannot see its old path.
4. **Self-review.** Write `gh pr diff <N>` to a file outside the repo and run `code-reviewer` on it. For a UI change, also run the Browser checks (CLAUDE.md › Browser checks) and send the screenshots to the user. Real problems → fix them first (step 6 rules), then come back here. Post a short summary as `gh pr comment <N> --body-file <file>`.
5. **Up to date and CI.** Behind `main` → `gh pr update-branch <N>` (a merge commit, never a rebase or force push); a conflict → in the PR's worktree `git fetch origin && git merge origin/main`, fix, commit, push. Then wait with `gh pr checks <N> --watch --fail-fast` in the background (not a polling loop).
6. **A check failed.** Read `gh run view <run-id> --log-failed`, find the root cause, fix it in the PR's worktree, commit, then `git fetch origin && git merge --no-edit origin/<branch>` (an `update-branch` commit may be there) and `git push -u origin <branch>`, back to step 5. Never rebase or force push. At most **3 rounds** in all, counting a rerun. A failure unrelated to the diff (a timeout, a network error) may be rerun once with `gh run rerun <run-id> --failed`. Stop and ask instead when: 3 rounds are used up; the fix would change a test only to make it pass (CLAUDE.md › Working Rules); or the fix needs a code-zone file (step 3).
7. **Merge.** All checks passed on head `<sha>` (from `gh pr view <N> --json headRefOid`) → `gh pr merge <N> --squash --match-head-commit <sha>`, in exactly this form, as its own command in the PR's worktree. No `--delete-branch`: gh would also switch the local checkout to `main`, which the main folder already has. A new commit after the check → back to step 5.
8. **Clean up.** `gh pr view <N> --json state` says `MERGED` → `git push origin --delete <branch>`, `git fetch --prune origin`; remove the PR's worktree with `git worktree remove ../shinn-<name>` (only if it is clean and no session uses it) and its local branch with `git branch -D <branch>`. Never touch another session's folder or branch.
9. **Report.** The PR link, the squash commit, how many fix rounds and what they fixed.
