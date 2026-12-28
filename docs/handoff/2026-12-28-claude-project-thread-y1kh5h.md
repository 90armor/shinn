# claude/project-thread-y1kh5h: Shinn can run on Vercel with a Turso database

2026-12-28. Asked for by the user, to try Shinn on the phone with the Mac off.

## Decisions

- Vercel's free plan with Turso's free plan, over Neon Postgres. Details: `docs/decisions/database.md` › Turso on Vercel.
- The hosted app starts empty (user, over moving the Mac's data). The Docker copy on the Mac stays as it is, data included; its data can still be moved later.
- The repo is public: no database copy in it, or in a GitHub Actions artifact.

## Next

- After the merge the user sets up Turso and Vercel (README › Hosting). Then check on the real site: `/api/health`, create a group, a duplicate member name, removing a member who is in an expense, and deleting and restoring a group with many expenses (each statement is a network call, inside Prisma's 5 s limit).
- A second PR, before friends get the address: backup, security headers, the link preview, and a rate limit (one rule in Vercel's Firewall, set by the user).
- Not tested: a real Turso server. The checks used a stand-in that speaks its HTTP protocol.

## Lessons

- A driver can pass every test on a local file and still differ over the network: the service tests passed with the libSQL adapter on a file, and 17 failed over HTTP.
