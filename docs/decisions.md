# Decisions Log

No entries here. The log lives in `docs/decisions/`, one file per area. Read the area file for the work you are doing. Add a new entry at the end of its section in that file (to change a decision in a condensed file, edit it in place); a new area is a new file plus a row in this table. Entry format and the condensing rules: `docs/FEATURE_PATTERN.md` › Decisions log.

| File                                                     | Sections                                                                                                      |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| [tooling.md](decisions/tooling.md)                       | Prisma setup; Project layout and lint; Dependency pins; Next.js and TypeScript config; CI; public/ folder     |
| [database.md](decisions/database.md)                     | SQLite and Prisma models; Server-only code; Test and dev databases                                            |
| [docker.md](decisions/docker.md)                         | Dev and production images; Database in Docker; CI docker-smoke job; Runner image contents and smoke additions |
| [money.md](decisions/money.md)                           | Money type and currencies; Parsing and formatting amounts; zod; Whole-unit MMK/KHR                            |
| [ui.md](decisions/ui.md)                                 | Design tokens; Components; /dev/components; Observed build cache                                              |
| [forms-and-pages.md](decisions/forms-and-pages.md)       | Services and validation; Form helpers; Cache Components; Group page layout and Modals                         |
| [groups-members.md](decisions/groups-members.md)         | Create group; Members; Name limits; Share link, recent groups, page titles; Uppercase ids; Rename and delete  |
| [expenses.md](decisions/expenses.md)                     | Expense model and add; Table and phone layout; Edit and delete                                                |
| [expense-split.md](decisions/expense-split.md)           | Equal split; Unequal split                                                                                    |
| [expense-date.md](decisions/expense-date.md)             | Expense date; Date range; Date picker                                                                         |
| [balance-settle.md](decisions/balance-settle.md)         | Balance logic; Balance view; Settle; Payment history and undo                                                 |
| [scope-and-activity.md](decisions/scope-and-activity.md) | v1 scope; Activity log                                                                                        |
| [e2e.md](decisions/e2e.md)                               | Setup; Browser behaviours                                                                                     |
| [security.md](decisions/security.md)                     | Access control; Dependency audit; Secrets in git history                                                      |
| [claude-hooks.md](decisions/claude-hooks.md)             | Settings deny rules; Guard hook; Format hook                                                                  |
| [claude-workflow.md](decisions/claude-workflow.md)       | Human review zones; Reviewer agents; Task skills and push gates; Commit trailer; Decisions log                |

## Names cited in code and docs

Comments and docs cite "docs/decisions.md" or "docs/decisions.md › <name>". Where each name lives:

- Guard hook, Format hook → claude-hooks.md
- Human review zones → claude-workflow.md
- Delete group, Share link, Page titles and noindex, recent groups → groups-members.md
- Phone layout for expenses → expenses.md
- Known limitations (settle), Same line after a settlement → balance-settle.md
- Access-control review, `/dev/components` must 404 in production, the effect entry, the dependency audit → security.md
- Docker layer cache, runner image, smoke script → docker.md
- The prisma-cli stage copies the app's `overrides` (Dockerfile) → security.md (the effect entry)
- Docker dev database file → docker.md
- Migration `mmk_khr_whole_units` → money.md; `add_expense_date` → expense-date.md; `add_expense_split` → expense-split.md
- `src/lib/limits.ts`: int64 sum bound → money.md › Amount cap and the int64 sum bound; split rows and the 1 MB Server Action body → expense-split.md
- The Money entry (database.md) → money.md › Integer minor units in a bigint; the cap in money.md (expenses.md) and "no int64 overflow, as decided for expenses" (balance-settle.md) → money.md › Amount cap and the int64 sum bound
- Member removal with settlements (`src/features/member/service.ts`) → balance-settle.md
- E2E hydration and double submit → e2e.md
- Parked gap: a Modal closed while pending (Remove, Mark as paid) → balance-settle.md (Settle), forms-and-pages.md (Group page layout and Modals)

## Open follow-ups

Stale facts found while condensing, each fixed in its own PR (file, entry, what is stale).

- money.md › Integer minor units in a bigint: "≈ 21.4M MMK" is now ≈ 2.1 billion MMK (MMK exponent 0, `src/lib/currency.ts`); "will be Prisma `BigInt`": the columns are `BigInt` (`prisma/schema.prisma`).
- money.md › Currencies and exponents: "`parseAmount`/`formatAmount` hard-code 2 decimals": `formatAmount` reads the exponent now; `parseAmount` still accepts at most 2 decimals (`DECIMAL_PATTERN`, `src/lib/money.ts`).
- money.md › parseAmount is strict: "`0.05` accepted" holds for USD only; `AMOUNT_PATTERN` no longer exists (the shared integer part is `INTEGER_PART`, `src/lib/money.ts`).
- money.md › Formatting without Intl: the examples `MMK 1,234.50`, `MMK -1,234.50` and `-0.00` are USD-shaped; MMK prints `MMK 1,234` / `MMK -1,234` (`src/lib/money.ts`).
- money.md › Amount cap and the int64 sum bound: "enforced in the expense schema" is now `positiveAmountSchema(currency)` in `src/lib/validation.ts`, for expense and settlement amounts; "Balances will be computed in JS `bigint`": they are (`computeNetBalances`, `src/lib/balance.ts`).
