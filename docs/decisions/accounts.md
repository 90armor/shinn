# Account decisions

Index and where to add entries: [docs/decisions.md](../decisions.md).

## Optional sign-in

### Accounts keep a list, not access

Signing in is optional and only keeps a person's list of groups (and who they are in each) on every device. A group's link still opens and changes it for anyone, signed in or not. Why: the list was only in one browser, which loses it when it is cleared or changed (user's request, 2026-12-30); friends must go on without an account. Rejected: private groups, because every friend would then need an account. (claude/project-thread-y6t2fe)

### Google only

The one way in is Google (user's choice, 2026-12-31). Why: no password to keep or reset, and nothing to buy. Rejected: a link or code by email, because the site has no domain of its own to send from; passkeys, because a lost one is a lost account. Limit: Google refuses to sign people in inside many apps' own browsers (Messenger, Viber), so the dialog says there to open Shinn in Safari or Chrome (`inAppBrowser.ts`, a guess by the user agent, so the button stays); not tried on a phone yet. (claude/project-thread-y6t2fe)

### Google sign-in without a package

`src/server/googleSignIn.ts` does OpenID Connect's code flow with Node's crypto and `fetch`: `state`, `nonce` and PKCE, all three in one HttpOnly cookie for 10 minutes. Why: one provider and one flow are little code, and a package brings its own tables and ids. Rules:

- An account is found by Google's `sub`, never by the email: an email can change and pass to someone else.
- The ID token's signature is not checked, because it comes straight from Google over TLS (Google's OpenID Connect guide accepts this). A token that came through the browser must never be passed to it.
- The start is a plain link (GET), because the CSP's `form-action 'self'` can stop a form that is redirected to Google.
- Without `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` the sign-in routes are 404 and `/api/account` says `enabled: false`. (claude/project-thread-y6t2fe)

## Sessions

### Session cookie

A random 256-bit token in an HttpOnly, SameSite=Lax cookie, Secure on https; the database holds only its SHA-256. It lasts 90 days, and starts them again when Shinn is used, at most once a day. Why: a copy of the database (a backup, too) can't be used to sign in, and a row can be ended at once, which a signed token can't. A failed look-up answers 503, never "signed out". (claude/project-thread-y6t2fe)

## The account's list

### Rows without a relation to the group

`UserGroup.groupId` is a plain id. Why: a deleted group can come back within 7 days under the same id, and is then on everyone's list again with nothing to copy or restore. `listAccountGroups` leaves a deleted group out and removes the row once the group is gone for good. An account keeps the 500 groups opened last (a device too). (claude/project-thread-y6t2fe)

### Adding a device's groups

`addAccountGroups` only adds: nothing on the account's list is lost, and an answer to "Who are you?" fills in a missing one but never replaces one. Why: at sign-in the device and the account may differ, and neither is known to be the newer. An answer that is no member of its group is dropped, and one whose member was removed later counts as not answered. Limit: a device does not know when it opened each group, so its whole list counts as opened now, which matters only past 500. (claude/project-thread-y6t2fe)

### The device's list is the working copy

Pages read and change only the device's list, signed in or not; `accountSync.ts` sends what is new in it to the account and brings in the rest, on load, when the tab is shown again and as the list changes. Why: every page works as before with no account, offline and before the server has answered. Rules:

- Nothing is taken off a device's list except by signing out, so a sync that goes wrong never loses a link. A group deleted elsewhere stays there until it is opened, as without an account.
- "Who are you?": an answer changed on this page wins and is saved (`setAccountGroupMe`); else the account's wins. Limit: a change whose save failed is tried again only until the page is reloaded or the person signs out.
- A device keeps 500 groups, signed in or not (was 100). Why: with fewer than the account, the lists could never be the same, and going back to 100 on deleting the account would drop links. Measured with 500 groups of 50 log entries: the dates request 44 ms, adding and listing them 44 ms each (Prisma 7.10.1, local SQLite, cloud container, 2026-12-31). Limit: "Show all" with 500 asks for overviews in 50 requests, half of what the host's rate limit allows in a minute.
- Who is signed in is kept in `localStorage` (`shinn.account`) as last heard, only so a page shows it at once; the session cookie decides. (claude/sign-in-screens-1798680748)

### Leaving an account

Signing out empties this device's list and goes Home (approved mockup): it may be a shared device. Deleting the account asks once more in the same dialog and leaves the list on this device, because the account's copy is gone for good and the links may be nowhere else. Before signing out, groups the account does not have yet are saved to it; if that fails the person stays signed in and is told so. A session that ended by itself also leaves it, and pressing Sign out then says so. The About page is the privacy policy named on Google's Branding page. (claude/sign-in-screens-1798680748)

## Testing

### A second E2E server with signing in on

Playwright starts the same build twice: port 3100 with no keys, as every other spec expects, and 3101 with made-up keys and `e2e/fakeGoogle.mjs` in place of Google's token endpoint. Each has its own database file, because two processes writing to one SQLite file refuse each other's transactions (37 of 300 in a try, 2026-12-31). Why: Google's page can't run in a test, and the off state must stay tested. (claude/sign-in-screens-1798680748)
