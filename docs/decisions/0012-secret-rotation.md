# 0012 Rotating SESSION_SECRET

## Decision

`SESSION_SECRET` signs the session cookie and the per-board passcode cookie. An optional
second secret, `SESSION_SECRET_PREVIOUS`, is accepted for verifying while a new one is rolled
out. Only the current secret signs (`sessionSecrets()` in `server.ts`).

## How to rotate

1. Generate a new value: `openssl rand -base64 48`.
2. `npx wrangler secret put SESSION_SECRET_PREVIOUS` with the **current** value.
3. `npx wrangler secret put SESSION_SECRET` with the **new** value. Members stay signed in:
   their cookies verify against the previous secret and are re-signed with the new one the
   next time their session is saved.
4. After the cookies' lifetime (30 days), or straight away if the old secret leaked:
   `npx wrangler secret delete SESSION_SECRET_PREVIOUS`. Cookies signed only with the old
   secret then stop working, and those members join the board again.

## Consequences

- If the old secret leaked, skip step 2: everyone is signed out at once, which is the point.
- Emailed sign-in codes (0013) are checked against both secrets, like cookies, so codes
  sent just before a rotation still work.
- Passcode attempt counters are keyed with the current secret, so a rotation resets them.
  The limits still apply from that moment.
- The previous secret is not in `wrangler.jsonc`'s required secrets and not in the
  generated `Env` type; `server.ts` declares it as optional.
