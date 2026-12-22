# chore/audit-mysql2: mysql2 override clears the audit job

2026-12-22. A new high advisory on mysql2 (pinned by prisma 7.10.1) failed `audit` on #109 and would fail every PR. The user approved an override to 3.25.0 in its own PR.

## Decisions

- `overrides.prisma.mysql2 = 3.25.0`. Details: `docs/decisions/security.md` › Audit, mysql2.

## Next

- Update #109 (feat/restore-expense) from main so its `audit` passes; then feat/restore-group, feat/about-page.

## Lessons

- An `audit` failure on a PR that changes no package is almost always a new advisory: check `main` and the advisory date before reading the diff.
