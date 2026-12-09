# Board passcode (#10)

## Decision

- Optional per board, set at creation or by the facilitator later. Existing boards have none.
- Stored in `board_passcodes` (migration 0015), a table of its own so earlier code never reads
  it and the hash can never ride along in `Board`.
- PBKDF2-SHA256, 100,000 iterations, 16-byte salt per hash; compared without early exit.
  6 to 64 characters. Arabic and Persian digits count as the same digits.
- **Enforced in `loadBoard`**, which every board route uses: pages, fragments, JSON, posts,
  joining, settings and the live socket. Only the passcode form opts out. A test walks
  `app/routes.ts`, so a new board route is covered or the test fails.
- Without access, a page request is redirected to the form and anything else gets `403` with
  `X-Access-Reason: passcode_required`. Neither says anything about the board.
- Access is a signed, `HttpOnly`, `SameSite=Lax`, `Secure` (on https) cookie scoped to the
  board's path, naming the board, the passcode version and an expiry (30 days) that the
  server checks. It is signed with `SESSION_SECRET` and follows the same rotation list.
- It is separate from membership: both are needed. Changing the passcode raises the version,
  so members keep their identity but must enter the new one. Removing it keeps the row, so
  old cookies cannot come back.

## Attempts

10 wrong tries per 10 minutes per board and network address, and 100 per hour per board.
Right answers are not counted. Counted in the board's Durable Object, one check at a time, so
simultaneous guesses cannot outrun the count. The object stores an HMAC of board id and
address, keyed with `SESSION_SECRET`, and deletes it by alarm after an hour. The Rate Limiting binding was not used here:
it is approximate and its longest window is a minute.

## Why hashing runs in the Durable Object

The documented CPU limit is 10 ms per request on Workers Free, too little for this hash, and
30 s per request for a Durable Object.

- <https://developers.cloudflare.com/workers/platform/limits/>
- <https://developers.cloudflare.com/durable-objects/platform/limits/>

## Live sockets

Each socket is tagged with the version it was authorised for. A change sends older sockets
`{"access":"ended"}` and closes them; the page then re-checks and moves to the form. The
message exists because in local `workerd` the close reached the browser about 10 s later. The
room refuses a late socket carrying an old version, and is named from the loaded board id, so
an escaped path cannot open a second room. Sockets only ever carried revision numbers.

## Consequences

- **Do not roll back to a release from before this one while any board has a passcode.**
  Earlier code does not read `board_passcodes`, so those boards would be open, silently.
- Code deployed before migration 0015 answers every board route with `500`.
- Native form posts are redirected to the form using `Sec-Fetch-Mode`; browsers without it
  see a plain refusal.
- After the board-wide limit, `Retry-After` still says ten minutes although it can be an hour.
- A facilitator who loses the passcode and the cookie cannot get back in; nothing resets it.
- Anyone with a board link can use up the board-wide allowance and stop others entering the
  passcode for up to an hour. People already in are unaffected.
- A passcode is shared by a team, so a short or obvious one is the weak point.
- Whether the Durable Object stays within CPU limits on the deployed account is unverified.
