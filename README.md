# Shinn

Shinn ဟာ group ထဲက အသုံးစရိတ်တွေကို မျှဝေပြီး ဘယ်သူက ဘယ်သူ့ကို ဘယ်လောက်ပေးရမလဲ (balance) ကို တွက်ပေးတဲ့ web app ဖြစ်ပါတယ်။ Login မလို — group link တစ်ခုနဲ့ share လုပ်ရုံပဲ။ UI က English ပါ။

## v1 Scope

Public v1 မှာ အောက်ပါ feature (၇) ခုပဲ ပါမယ် — **ဒီထက်မပိုရ**:

1. Group ဆောက် / နာမည်ပြင် / ဖျက် (create, rename, delete group)
2. Member ထည့် / နာမည်ပြင် / ဖယ် (add, rename, remove member)
3. Expense ထည့် / ပြင် / ဖျက် — ရက်စွဲပါ၊ ခွဲနည်း equal / exact amounts / shares (add, edit, delete expense; date; split modes)
4. Balance ကြည့်ခြင်း (view balance — ဘယ်သူက ဘယ်သူ့ကို ဘယ်လောက်ပေးရမလဲ + member တစ်ယောက်ချင်း)
5. Payment မှတ်ခြင်း (mark as paid) + payment history + undo
6. Group link share + ဒီ device မှာ ဖွင့်ခဲ့တဲ့ recent groups
7. Activity log (ဘာ၊ ဘယ်တော့ ပြောင်းခဲ့လဲ — login မရှိလို့ "ဘယ်သူ" မပါ)

ဒီ feature တွေကို ပြင်ခြင်း/ချောမွေ့အောင်လုပ်ခြင်း (ဖုန်း layout၊ currency ဒဿမ၊ page title၊ 404/error page၊ bug fix) က scope ထဲမှာပါ — feature အသစ်ထပ်ထည့်တာမဟုတ်ပါ။

အခြား feature (login/accounts, multi-currency/FX, recurring expense, notification, receipt photo, CSV export, Burmese UI, dark mode, partial/manual payment amount, စသည်) ကို ဒီ scope အတွင်း ထည့်မည်မဟုတ်ပါ။ Hosting (deploy, backup, rate limit) ကို သီးသန့် plan နဲ့ လုပ်ပါမယ်။

## Known limitations

- Anyone with a group link can view, edit and delete that group, including undoing payments (no login in v1). The activity log shows what changed and when, not who.

## Git Workflow

- `main` ပေါ်မှာ **တိုက်ရိုက် commit/push လုပ်ခွင့်မရှိပါ**။
- အလုပ်တိုင်းကို branch အသစ်ဆောက်ပြီး PR ဖြင့်သာ `main` ထဲ merge လုပ်ပါ (`feat/...`, `fix/...`, `chore/...`)။
- Merge မလုပ်မီ review လိုအပ်ပါတယ်။

## Docker နဲ့ run နည်း

- Dev server စတင်ရန်: `docker compose up --build`
- ရပ်ရန်: `docker compose down`
- SQLite data ဖိုင်ကို host ရဲ့ `./data` directory မှာ persist လုပ်ပါတယ် (`./data` → container `/app/data`)
- `DATABASE_URL` ကို `docker-compose.yml` ရဲ့ `environment:` ထဲမှာ တိုက်ရိုက်သတ်မှတ်ထားပါတယ် (`.env` ကို container ထဲ bind mount ကတစ်ဆင့်မြင်ရပေမယ့် `environment:` တန်ဖိုးက ဦးစားပေးပါတယ်)
- `package.json` ပြောင်းရင် `docker compose down -v && docker compose up --build` ပြန်run ပါ (node_modules volume ပြန် rebuild ဖို့)

## Database

SQLite + Prisma 7 (better-sqlite3 adapter). Schema: `prisma/schema.prisma`; migrations are committed in `prisma/migrations`. App code gets the client from `getDb()` in `src/server/db.ts`.

| Where | SQLite file | `DATABASE_URL` |
| --- | --- | --- |
| Local `npm run dev` | `./data/dev.db` | `file:./data/dev.db` (from `.env.example`) |
| `docker compose up` (dev) | `./data/docker.db` on the host | `file:/app/data/docker.db` (set in `docker-compose.yml`) |
| Production `runner` image | `/app/data/app.db` on a volume | `file:/app/data/app.db` (image default) |
| `npm run test:e2e` (Playwright) | `./data/e2e.db` | set by `playwright.config.ts` |

Local and Docker dev use different files on purpose: two processes on one SQLite file over a Docker bind mount can hit lock errors.

Commands:

- `npm run db:generate` — generate the Prisma client into `src/generated/prisma` (gitignored; run after clone and after schema changes)
- `npm run db:migrate -- --name <change>` — create + apply a new migration from schema changes (dev only)
- `npm run db:deploy` — apply committed migrations, no prompts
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

## E2E tests

Playwright, Chromium only. Tests live in `e2e/`; config in `playwright.config.ts`.

- Once: `npx playwright install chromium` (browsers go to `~/Library/Caches/ms-playwright` on macOS)
- `npm run test:e2e` — runs `db:deploy` on `./data/e2e.db`, `next build`, then `next start` on `127.0.0.1:3100`, and runs the tests. It never touches `dev.db`/`docker.db`, and fails if port 3100 is already in use.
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
- [ ] Phase 4 — public v1 features (v1 Scope above)
  - [x] v1 scope (README, CLAUDE.md)
  - [x] Activity log
  - [x] Expense edit/delete
  - [ ] Payment history + undo
  - [ ] Share link, recent groups, page titles, 404/error pages
  - [ ] Phone layout for expenses
  - [ ] Whole-unit MMK/KHR (no decimals)
  - [ ] Expense date
  - [ ] Unequal split (exact amounts, shares)
  - [ ] Rename group/member, delete group
