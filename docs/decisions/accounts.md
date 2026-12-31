# Account decisions

Index and where to add entries: [docs/decisions.md](../decisions.md).

## Optional sign-in

### Accounts keep a list, not access

Signing in is optional and only keeps a person's list of groups (and who they are in each) on every device. A group's link still opens and changes it for anyone, signed in or not. Why: the list was only in one browser, which loses it when it is cleared or changed (user's request, 2026-12-30); friends must go on without an account. Rejected: private groups, because every friend would then need an account. (claude/project-thread-y6t2fe)

### Google only

The one way in is Google (user's choice, 2026-12-31). Why: no password to keep or reset, and nothing to buy. Rejected: a link or code by email, because the site has no domain of its own to send from; passkeys, because a lost one is a lost account. Limit: Google refuses to sign people in inside many apps' own browsers (Messenger, Viber), so the screens must send them to Safari or Chrome; not tried yet. (claude/project-thread-y6t2fe)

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

`UserGroup.groupId` is a plain id. Why: a deleted group can come back within 7 days under the same id, and is then on everyone's list again with nothing to copy or restore. `listAccountGroups` leaves a deleted group out and removes the row once the group is gone for good. An account keeps the 500 groups opened last (a device keeps 100). (claude/project-thread-y6t2fe)

### Adding a device's groups

`addAccountGroups` only adds: nothing on the account's list is lost, and an answer to "Who are you?" fills in a missing one but never replaces one. Why: at sign-in the device and the account may differ, and neither is known to be the newer. An answer that is no member of its group is dropped, and one whose member was removed later counts as not answered. Limit: a device does not know when it opened each group, so its whole list counts as opened now, which matters only past 500. (claude/project-thread-y6t2fe)
