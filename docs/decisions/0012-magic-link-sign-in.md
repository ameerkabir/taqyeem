# Magic-link sign-in (spike)

Status: spike, not for merge as is. Number 0011 is taken by #79.

## Why

Membership lives in one browser's session cookie. A facilitator who changes device, clears
cookies or comes back after 30 days loses their boards and the facilitator role. Email
sign-in by link lets them get back without passwords, and gives a "My boards" list.

## How it fits Remix 3

Remix has no magic-link helper, but `remix/auth` treats any server-checked secret as a
credential, and the emailed token is one:

| Step | Remix piece |
| --- | --- |
| Check the token from the form | `createCredentialsAuthProvider({ parse, verify })` + `verifyCredentials()` |
| Rotate the session id before writing identity | `completeAuth(context)` then `session.set("auth", { accountId })` |
| Read the account back on later requests | `auth({ schemes: [createSessionAuthScheme(...)] })` from `remix/middleware/auth`, as route middleware |
| Routes that must be signed in | `requireAuth()` (not used yet: My boards works signed out too) |
| Sign out | `session.unset("auth")` + `session.regenerateId(true)` |
| Cross-site POSTs | the existing `cop()` middleware |

`auth()` is route middleware here, not router-wide: adding it to the router changes the
app-wide context type and breaks the small test routers that build their own middleware.

Sending email is not Remix's job. `SignInMail` is a dependency like `PasscodeService`:
outside production it logs the link; production has none until a provider is chosen, and
the form then answers 503.

## What the spike does

- `0016_accounts.sql`: `accounts` (unique email), `sign_in_links` (SHA-256 of the token
  only, 15-minute expiry, single use) and `members.account_id`.
- `/sign-in`: email form. Same answer whether or not the address has an account. At most
  5 links per address per hour.
- `/sign-in/link?token=…`: a page with a **Sign in** button. Opening the link does not sign
  in, because mail scanners open links. `Referrer-Policy: no-referrer`, `no-store`.
- Signing in links this browser's memberships to the account (unless another account holds
  them), then adds the account's memberships to this browser.
- `/boards`: My boards, signed in or not. `/sign-out` keeps this browser's boards.
- A passcode-protected board still asks for its passcode on the new device.

## Before this ships

- **Email provider.** Options: Cloudflare's own email sending (check availability), Resend,
  Postmark or Amazon SES over HTTPS. Needs a sending domain with SPF/DKIM/DMARC, the email
  text in English and Arabic, and the provider named on the privacy page.
- **Linking new boards.** Boards created or joined while signed in are linked on the next
  My boards visit; link them at create/join instead.
- **Abuse.** Add a per-address-and-IP limit through the existing rate limits, not only per
  email.
- **Sign out on a shared computer.** Decide whether it should also forget this browser's
  boards.
- **Account deletion and export** (GDPR), and expiring unused `sign_in_links` rows.
- **Navigation.** Link My boards from the header menu.
- **Local dev.** `wrangler.jsonc` sets `APP_ENV=production`; put `APP_ENV=development` in
  `.dev.vars` to get logged links.
