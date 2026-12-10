# Email sign-in by code or link (spike)

Status: spike, not for merge as is.

## Why

Membership lives in one browser's session cookie. A facilitator who changes device, clears
cookies or comes back after 30 days loses their boards and the facilitator role. Email
sign-in gets them back without passwords, and gives a "My boards" list.

## Shape: follow remix/auth's proposed email providers

remix-run/remix#11964 proposes `createMagicLinkAuthProvider()` and
`createEmailOTPAuthProvider()` for `remix/auth` (open, unreviewed, not in Remix 3.1.0).
`app/auth/email-sign-in/` (one provider per file) copies its behaviour so we can switch when it ships:

- One live credential per address and method. A new email replaces the earlier link and
  code, and only once the email was sent. At most one email per address per minute.
- Link tokens are 256-bit; only their SHA-256 is stored. Codes are 6 digits; only an
  HMAC keyed by the session secrets is stored. The current secret signs new codes and the
  previous one (`SESSION_SECRET_PREVIOUS`, 0012) still verifies, so a rotation keeps
  pending codes working.
- A credential is deleted when it is checked, so it works once and two requests cannot
  share one attempt. A wrong code is put back with one more attempt; 3 wrong attempts end it.
- Links are built from `APP_URL`, never from the request's Host.
- Where to go after signing in is stored with the link (or in the session for codes), and
  checked with `safeReturnTo`.
- Addresses are normalized to a conservative ASCII form; `%`, `!`, quotes and the like
  are refused.
- Failures are typed (`invalid_email`, `rate_limited`, `invalid_token`, `expired_token`,
  `invalid_code`, `expired_code`, `too_many_attempts`), not exceptions.

One email carries both a code and a link. The code page is where the flow lands, because
on phones a link tapped in a mail app often opens in that app's own browser, which would be
signed in instead of the one holding the board.

Opening the link only shows a **Sign in** button: mail scanners open links to check them.

## Remix pieces used today

| Step | Remix piece |
| --- | --- |
| Rotate the session id before writing identity | `completeAuth(context)` then `session.set("auth", { accountId })` |
| Read the account back | `auth({ schemes: [createSessionAuthScheme(...)] })` as route middleware |
| Sign out | `session.unset("auth")` + `session.regenerateId(true)` |
| Cross-site POSTs | the existing `cop()` middleware |

`auth()` is route middleware, not router-wide: adding it to the router changes the app-wide
context type and breaks the small test routers.

## Sending: Cloudflare Email Service

`bootstrap/sign-in-mail.ts` uses the `send_email` binding's message builder
(`env.EMAIL.send({ from, to, subject, text, html })`, typed in `@cloudflare/workers-types`).
`wrangler.jsonc` binds `EMAIL` with `allowed_sender_addresses: ["sign-in@qulrayak.com"]`, and
sets `APP_URL` and `EMAIL_FROM`.

- **Local:** `npm run dev` simulates the binding. Wrangler logs each message and writes its
  text and HTML parts under `.wrangler/tmp/email/`. Put `APP_URL=http://localhost:5173` and
  `APP_ENV=development` in `.dev.vars`.
- **Production:** not tried. Before deploying, onboard `qulrayak.com` as a sending domain in
  Email Service (it adds SPF/DKIM records on Cloudflare DNS) and confirm the account can send
  to any address. Without `APP_URL`, or without the binding in production, sign-in answers
  "not available yet". Availability, limits and pricing could not be read from here
  (the docs site was blocked); check them in the dashboard.

## What the spike does

- `0016_accounts.sql`: `accounts`, `email_auth_entries`, `members.account_id`.
- `/sign-in` → email → `/sign-in/code`; or the link → `/sign-in/link` → button.
- Signing in links this browser's memberships to the account (unless another account holds
  them), then adds the account's memberships to this browser. A passcode-protected board
  still asks for its passcode on the new device.
- `/boards`: My boards, signed in or not. `/sign-out` keeps this browser's boards.

## Personal data (GDPR)

- `/account` (signed in only) offers **Download my data** and **Delete my account**.
- `/account/export` returns JSON: the account's email and creation time, and for every
  membership held by this browser or linked to the account, the board's name, the role,
  the display name and avatar, and the notes that member wrote (marked when posted
  without a name). Other members' names and notes are not included. It works signed out
  too, for this browser's boards.
- Deleting the account deletes pending codes and links for the address, then the account
  row, which unlinks its memberships through the foreign key in the same statement. D1 has
  no transactions; in this order a failure part way leaves the account whole, and deleting
  again finishes. Other devices are signed out on their next
  request, because the auth scheme no longer finds the account. Boards and their content
  stay: they belong to the board, and the facilitator can delete the whole board (0011).
- Expired codes and links are deleted whenever a new one is stored.
- Still missing: removing just your own name, notes or votes from a board you do not run.
  The privacy page says so.

## Before this ships

- Production email: domain onboarding and a real send to Gmail and Outlook (spam folder?).
- Link boards at create/join while signed in (now on the next My boards visit).
- A per-address-and-IP limit through the existing rate limits.
- Decide whether sign out on a shared computer should also forget this browser's boards.
- Link My boards and Sign in from the header menu.
- Swap to `remix/auth`'s providers when #11964 is released.
