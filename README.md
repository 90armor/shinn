# Shinn

Shinn is a web app for sharing a group's expenses; it works out the balances (who has to pay whom, and how much). No login needed — you just share one group link. The UI is in English.

## v1 Scope

Public v1 has only the following 11 features — **nothing beyond these**:

1. Create, rename and delete a group
2. Add, rename and remove a member
3. Add, edit and delete an expense — with a date; split modes: equal / exact amounts / shares; exact amounts can carry an optional note per person (what they had)
4. View balance — who has to pay whom and how much, plus each member's own balance
5. Record a payment (mark as paid, or part of the amount) + payment history + undo
6. Share the group link (copy it, or open the phone's share menu) + recent groups opened on this device
7. Activity log (what changed, and when — no "who", because signing in is optional and a change is not tied to an account)
8. Share summary — a plain-text summary of the latest expense (each person, what they had, how much), of all expenses or of who pays whom, to copy into a chat or send from the phone's share menu
9. Repeat an expense — one Repeat button on the group page lists the group's past expenses (one row per description, its newest copy in list order: newest date, then last added); picking one opens Add expense filled in from it, dated today (a manual copy, not a recurring expense)
10. See what you owe — pick your own name once in a group and it shows "You owe" / "You get back" at the top, and on the group's row on the home page; the choice is kept on this device, and in the account of someone signed in
11. Sign in with Google, optional — a signed-in person's list of groups is kept in their account, so it shows on every device; everyone else uses Shinn as before, and a group's link still opens it for anyone. Off until the host sets Google's keys (Hosting › Sign in with Google)

Fixing or polishing these features (phone layout, currency decimals, page titles, 404/error pages, a System / Light / Dark theme choice remembered on this device, bug fixes) is in scope — it is not adding a new feature. That includes the UI redesign: a sidebar with your groups, a Get started guide for a new group, the group page's who-pays-whom card and tabs, a phone layout with a menu and bottom sheets, and restyled light and dark colours. Restoring a deleted expense or a deleted group for 7 days (the user asked for it in the outsider review, item 5) is in scope too, and so is an About page (what is stored, who can see it, what a delete does, a contact address; same review).

Other features (private groups, other sign-in ways, multi-currency/FX, recurring expense, notification, receipt photo, CSV export, Burmese UI, etc.) will not be added within this scope. Hosting: see Hosting below.

## Known limitations

- Anyone with a group link can view, edit and delete that group, including undoing payments (an account changes only your own list, not who can open a group). The activity log shows what changed and when, not who.
- A deleted expense or group can be restored for 7 days (a group by anyone with its link); its copy is removed for good after at least 7 days (on the next delete, restore or group page load, no timer).

## Git Workflow

- **No direct commits or pushes** to `main`.
- Every task gets a new branch and is merged into `main` only through a PR (`feat/...`, `fix/...`, `chore/...`).
- A review is required before merging.

## Running with Docker

- Start the dev server: `docker compose up --build`
- Stop it: `docker compose down`
- The SQLite data file persists in the host's `./data` directory (`./data` → container `/app/data`)
- `DATABASE_URL` is set directly under `environment:` in `docker-compose.yml` (the container can see `.env` through the bind mount, but the `environment:` value takes priority)
- When `package.json` changes, run `docker compose down -v && docker compose up --build` again (to rebuild the node_modules volume)

## Database

SQLite + Prisma 7 (better-sqlite3 adapter for a file, libSQL adapter for Turso). Schema: `prisma/schema.prisma`; migrations are committed in `prisma/migrations`. App code gets the client from `getDb()` in `src/server/db.ts`.

| Where | SQLite file | `DATABASE_URL` |
| --- | --- | --- |
| Local `npm run dev` | `./data/dev.db` | `file:./data/dev.db` (from `.env.example`) |
| `docker compose up` (dev) | `./data/docker.db` on the host | `file:/app/data/docker.db` (set in `docker-compose.yml`) |
| Production `runner` image | `/app/data/app.db` on a volume | `file:/app/data/app.db` (image default) |
| `npm run test:e2e` (Playwright) | `./data/e2e.db` | set by `playwright.config.ts` |
| Vercel (Hosting, below) | none: a Turso database | `libsql://…` + `DATABASE_AUTH_TOKEN`, set in Vercel only |

Local and Docker dev use different files on purpose: two processes on one SQLite file over a Docker bind mount can hit lock errors.

Commands:

- `npm run db:generate` — generate the Prisma client into `src/generated/prisma` (gitignored; run after clone and after schema changes)
- `npm run db:migrate -- --name <change>` — create + apply a new migration from schema changes (dev only)
- `npm run db:deploy` — apply committed migrations, no prompts
- `npm run db:deploy:turso` — the same for the hosted Turso database, which `db:deploy` can't reach; Vercel runs it before each build
- `npm run db:backup` — copy the hosted Turso database into a file on this computer (Hosting › Backup)
- `npm run db:reset` — **DEV ONLY: deletes all data without asking**, then re-applies all migrations
  - `npm run db:reset` resets `./data/dev.db`
  - `docker compose run --rm app npm run db:reset` resets `./data/docker.db`

Local first run: `npm ci && npm run db:generate && npm run db:deploy && npm run dev`, then `curl localhost:3000/api/health` → `{"status":"ok"}` (503 if the database can't be opened).

`docker compose up --build` needs no extra steps: the container runs `db:generate`, then `db:deploy`, then `npm run dev`.

Production `runner` image — migrations run automatically at container start (`docker-entrypoint.sh`); if they fail, the container exits non-zero and the server does not start:

```sh
docker build --target runner -t shinn .
docker run -p 3000:3000 -v shinn-data:/app/data shinn
curl localhost:3000/api/health
```

The container runs as uid 1001 and SQLite needs a writable `/app/data` directory. A named volume (above) works as is. To use a host folder instead (`-v "$PWD/prod-data":/app/data`), on a Linux host make it writable first: `sudo chown 1001:1001 prod-data` (Docker Desktop on macOS maps ownership automatically).

## Hosting

The public app runs on Vercel's free Hobby plan, with its data in a Turso database (free plan). Settings are in `vercel.json`: functions run in Singapore (`sin1`), next to the database, and only `main` is deployed. **Merging to `main` puts it live**: Vercel applies pending migrations to Turso, builds, then switches over. If the migration or the build fails, the version that is already live stays up. A migration is not undone when the build after it fails, so the live code must still work with the new schema (`docs/decisions/database.md` › Turso on Vercel).

Set up once:

1. Turso: create a database in Singapore (if that is not offered, take the nearest location and change `regions` in `vercel.json` to match). Copy its `libsql://…` URL and create a read and write token.
2. Vercel: import this repo. Under Environment Variables, for **Production** only, add `DATABASE_URL` (the URL) and `DATABASE_AUTH_TOKEN` (the token), then deploy.
3. Open `https://<project>.vercel.app/api/health` → `{"status":"ok"}`.

Never put the token in the repo, a chat or `.env.example`. This repo is public, so never put a copy of the database in it or in a GitHub Actions artifact.

### Sign in with Google

Optional: with no keys set, signing in is off and the rest of the app works. To turn it on, once:

1. console.cloud.google.com: make a project, then under **Google Auth Platform** fill in **Branding** (app name, your email, home page `https://shinn-nu.vercel.app`, privacy policy `https://shinn-nu.vercel.app/about`; **Publish app** stays grey until it is complete), and set **Audience** to External and publish it (In production). Only the name, email and profile scopes are used.
2. **Clients** › **Create client** › Web application. Authorized redirect URI: `https://shinn-nu.vercel.app/api/auth/google/callback`. Copy the client ID and secret.
3. Vercel › Environment Variables, for **Production** only: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, then redeploy. `https://<site>/api/account` then says `"enabled":true`.

Never put the secret in the repo or a chat. Google's page shows the site's address instead of the name Shinn until the app's brand is verified there.

### Rate limit

One rule in Vercel's Firewall (the Hobby plan allows one), set by hand; it is not in the code:

1. Vercel: open the project › **Firewall** › **Configure** › **+ New Rule**. Name it `Limit saves`.
2. **If**: Method, Equals, `POST`. **Then**: Rate Limit, Fixed Window, 60 seconds, 100 requests, key IP Address, action Too Many Requests (429).
3. **Save Rule** › **Review Changes** › **Publish**.

Every save is a POST, and an open group page asks for other people's changes 4 times a minute, also by POST. So 20 people with a group open behind one address (one Wi-Fi, or one mobile carrier) use 80, which leaves about 20 a minute for saves and for people coming back to the tab. Vercel counts per region. If the Firewall page shows real people being stopped, raise the 100.

### Backup

Turso can go back to any moment of the last 24 hours on the free plan (`turso db create <new name> --from-db shinn --timestamp <time>`, then steps 2 and 3 below with the new name). For anything older, about once a week:

- Once: `brew tap libsql/sqld && brew trust --formula libsql/sqld/sqld` (the Turso CLI needs `sqld` from there), `brew install tursodatabase/tap/turso`, then `turso auth login`.
- `npm run db:backup` saves a checked SQLite file such as `~/Shinn-backups/shinn-20261228T085516Z.db` (the time is UTC) and prints how many groups and expenses it holds. Never copy one into this public repo. Backups older than 30 days are removed when a new one is made; the About page tells people so.

To bring one back, into a new database, so nothing is overwritten (steps from Turso's docs). Step 1 was tried on 2027-01-02 with a throwaway database: the data came back whole. Steps 2 and 3, switching the live site over, have not been tried:

1. `turso db create shinn-restored --from-file ~/Shinn-backups/<file>`
2. In Vercel, change `DATABASE_URL` and `DATABASE_AUTH_TOKEN` to the new database's, then redeploy and check the site.
3. Change `DATABASE` in `scripts/backup-turso.mjs` to `shinn-restored`, or the next backup copies the old database.

## E2E tests

Playwright, Chromium only. Tests live in `e2e/`; config in `playwright.config.ts`.

- Once: `npx playwright install chromium` (browsers go to `~/Library/Caches/ms-playwright` on macOS)
- `npm run test:e2e` — runs `db:deploy` on `./data/e2e.db`, `next build`, then `next start` on `127.0.0.1:3100` and again on 3101 with signing in on (Google faked, `./data/e2e-signin.db`), and runs the tests. It never touches `dev.db`/`docker.db`, and fails if either port is already in use.
- `npm run test:e2e -- --repeat-each=5` — stability check
- `npx playwright show-report` — HTML report (traces of failed tests)
- `./data/e2e.db` is never reset (each test creates its own group); delete it any time to start fresh.
- `next start` prints a warning about `output: "standalone"`; it still serves the app and can be ignored here.

CI runs the same command in the `e2e` job and uploads the report only when it fails.

## Troubleshooting

- Observed once (cause unconfirmed): after editing `src/app/globals.css`, `next dev` and `next build` kept serving the old stylesheet until `.next/cache/turbopack` (dev: `.next/dev/cache/turbopack`) was moved aside and the app rebuilt.

## Phase Checklist

- [x] README.md — project scope + git rules
- [x] CLAUDE.md — AI assistant working rules
- [x] .gitignore — Node/Next.js baseline
- [x] .claude/settings.json — permission guardrails (.env deny, read-only git allow)
- [x] Phase 1 — Next.js + TypeScript scaffold, Prisma + SQLite, Tailwind, Vitest, ESLint/Prettier, GitHub Actions CI
- [x] Phase 2 — design system, shared lib, DB foundation, create-group slice (PRs #9–#11)
- [x] Phase 3 — MVP features (practice MVP, 5 features)
  - [x] Create group
  - [x] Member add/remove
  - [x] Add expense
  - [x] View balance
  - [x] Settle
- [x] Phase 4 — public v1 features (v1 Scope above)
  - [x] v1 scope (README, CLAUDE.md)
  - [x] Activity log
  - [x] Expense edit/delete
  - [x] Payment history + undo
  - [x] Share link, recent groups, page titles, 404/error pages
  - [x] Phone layout for expenses
  - [x] Whole-unit MMK/KHR (no decimals)
  - [x] Expense date
  - [x] Unequal split (exact amounts, shares)
  - [x] Rename group/member, delete group
- [ ] Phase 5 — UI redesign and 3 new features (v1 Scope above)
  - [x] v1 scope (README, CLAUDE.md, code-reviewer)
  - [x] Sidebar
  - [x] Field styles and tokens
  - [x] Create group with members
  - [x] Get started
  - [x] Group page hero + tabs
  - [x] Phone layout
  - [x] Dark colours
  - [x] Per-person note (exact amounts)
  - [x] Share summary
  - [x] Repeat an expense
  - [x] Who are you / You owe
  - [x] UI review against the mockup
    - [x] A: Group header (#79)
    - [x] B: Who-pays-whom rows (#80)
    - [x] C: Expenses list and Expense detail (#81)
    - [x] D: Members tab (#82)
    - [x] E: Add expense form (#83)
    - [x] F: Home groups list (#84)
    - [x] G: Toasts, skeleton, 404, ☰ (#85)
