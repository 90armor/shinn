# CLAUDE.md

@AGENTS.md

## Project

Shinn — a public web app (v1) that works out balances for shared group expenses. For the scope and the v1 feature list see README.md › v1 Scope (only 10 features — nothing beyond these).

New account, project or thread: read docs/HANDOFF.md first, then the entries in docs/handoff/ newest first (chat decisions, work in progress, how the user works).

## Stack

- Next.js + TypeScript + zod (validation)
- SQLite + Prisma
- Tailwind CSS
- Vitest (unit), Playwright (e2e)
- ESLint + Prettier, GitHub Actions (CI)

## Commands

- `npm run dev` — Next.js local dev server
- `npm run lint` — ESLint check
- `npm run format` / `format:check` — Prettier write / check (CI runs format:check)
- `npm run typecheck` — generates Next.js route types, then TypeScript no-emit check
- `npm run build` — production build
- `npm run test` — Vitest unit tests (`src/**/*.test.ts` + `.claude/hooks/`, next to the code they cover)
- `npm run test:e2e` — Playwright E2E, Chromium (`e2e/*.spec.ts`; builds + starts on 127.0.0.1:3100 with `./data/e2e.db`; once: `npx playwright install chromium`)
- `docker compose up --build` / `down` / `run --rm app npm run <cmd>` — Docker dev workflow (build & run, stop, run lint/typecheck/test in container)

## Naming & Structure Conventions

- `src/app` — Next.js App Router routes
- `src/components` — shared UI components, PascalCase filenames
- `src/lib` — shared utilities, camelCase filenames
- Check `src/lib/README.md` before writing a helper — reuse what exists.
- UI: tokens + src/components only, no raw colors (docs/DESIGN_SYSTEM.md); preview at /dev/components (dev only).
- `src/features/<name>` — per-feature folder, created when that feature's code lands; copy docs/FEATURE_PATTERN.md
- `prisma/` — schema + committed migrations; Prisma client lives in `src/server/db.ts` (server-only, never src/lib); `db:*` scripts: README › Database

## Git Workflow

- Never push or commit directly to `main`. Push and open a PR only when the user says so, with `git push -u origin <branch>` (full refspec).
- Create a branch with `git switch --no-track -c <prefix>/<name> origin/main` (`git config branch.<prefix>/<name>.merge` must be empty); merge only through a PR — prefix: `feat/` | `fix/` | `chore/`.
- One feature/fix = one branch = one PR; keep PRs small.
- Commit message prefix: `feat:` / `fix:` / `chore:`; write them short and clear. The PR title becomes the squash commit, so it must be one line, with a prefix, that describes the whole PR.
- Merging: Claude merges a PR only when the user's own message says "merge" for that PR, through `/merge` (`.claude/skills/merge/SKILL.md`), and only as `gh pr merge <N> --squash --match-head-commit <sha>` once every check passed on that sha. A PR that touches a code zone (any `.github/CODEOWNERS` zone except the doc zones README.md, FEATURE_PATTERN, DESIGN_SYSTEM, src/lib/README.md and docs/decisions/) is the user's to merge. CI fixes: at most 3 rounds, then ask. Why: docs/decisions.md › Claude merges PRs.

## Working Rules

- Before writing or changing code, show the plan first and start only after the user's OK.
- Before writing anything new, first search for existing code/utilities.
- Every new feature/fix needs a test. For a bug fix, write the test first and show it failing before fixing.
- When a test fails, find and fix the root cause — do not edit the test to force a pass. If you change a test file, explain why.
- Do not do more than was asked (no over-engineering, unnecessary refactors or speculative features).
- Install/scaffold the stack only in an approved phase.
- If anything is unclear, ask instead of guessing.
- When a feature/fix is finished, add a docs/handoff/ entry in the same PR (new decisions, what's next, lessons; format: docs/handoff/README.md), so work can move between Claude accounts. Do not edit docs/HANDOFF.md itself; only a fold PR does.

## Browser checks (Playwright MCP)

- `.mcp.json` adds the Playwright MCP server (`npx -y @playwright/mcp@latest`); Claude Code asks each account once before it starts it.
- Use it to check a UI change yourself before the final report: run the dev server (README › Database), open the changed page, and look at it on a phone (375×812) and on desktop, in light and dark (the Theme choice in the sidebar, just above its note; on a phone open ☰ Menu). Say what you checked in the report. It does not replace E2E tests.
- Skip it when a change has no UI.
- Open only the local dev server (`http://localhost…` or `http://127.0.0.1…`). Never open a `file://` URL or upload a secret file: the guard hook does not see MCP tool calls, so the secret-file rule below rests on you here.
- `code-reviewer` and `work-reviewer` never use MCP tools: their `tools: Read, Grep, Glob` list already leaves them out, so keep it that way (more context and tokens, no review gain).

## Absolute Don'ts

- Never read or open any `.env*` file (as in `.gitignore` — `.env`, `.env.local`, … secret files) — `.env.example` may be read and edited.
- Never push directly to `main`. Never run `git push --force`, `rm -rf` or destructive git commands. Never merge outside Git Workflow › Merging (no `--admin`, `--auto`, merge through `gh api`, or a code-zone PR).
- `.claude/hooks/guard.mjs` (PreToolUse) enforces the rules above by blocking such tool calls. If blocked, do not try again in another form, through a variable or with a script — ask the user. What it cannot catch: docs/decisions.md › Guard hook.
- Never add a dependency/package the user did not ask for.
