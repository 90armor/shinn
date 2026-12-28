# claude/project-thread-r0ukha: backup, security headers and link preview, before friends get the address

2026-12-28. The second hosting PR (after #134). The app is live at https://shinn-nu.vercel.app and works on the user's iPhone.

## Decisions

- Preview picture: the dark one with the wordmark, over a light one with an example debt. Details: `docs/decisions/groups-members.md` › Link preview in chat apps.
- Backups by hand on the Mac, about once a week, kept 30 days. Details: `docs/decisions/database.md` › Backup of the hosted database.
- Rate limit: one Vercel Firewall rule set by the user. Details: `docs/decisions/security.md` › Rate limit.

## Next

- After the merge the user sets the Firewall rule, runs the first `npm run db:backup`, and sends a link in Viber and Messenger (README › Hosting). Then friends can have the address.
- Check that Vercel's build log says Node 24.
- Not tested: a real `turso` dump, restoring one into Turso, how Viber draws the card.

## Lessons

- The Turso CLI's `.dump` exits 0 even when the server refused, so its exit code proves nothing.
