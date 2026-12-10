# Rate limits on creating and joining boards (#24)

## Decision

| Action | Limit | Key | Counted |
| --- | --- | --- | --- |
| Create a board | 5 per minute | network address | valid submissions |
| Join a board | 60 per minute | board and network address | valid submissions by non-members, taken names included |
| Members on a board | 100, organiser included | board | enforced in one `INSERT … SELECT` |

- The two per-minute limits use the Workers Rate Limiting binding
  (`ratelimits` in `wrangler.jsonc`). It needs no storage and works in local development.
- Cloudflare documents these counts as approximate, per location and eventually consistent.
  They slow abuse; they are not exact and not an access check. If the limiter errors, the
  request goes through.
- The address is `CF-Connecting-IP`, with IPv6 reduced to its /64. It is used as a key and
  is not stored or logged by the app.
- The key has no hostname, so `qulrayak.com` and `workers.dev` share one allowance.
- 60 per minute leaves room for two 30-person teams behind one office address.
- A refusal is `429` with `Retry-After: 60` on the same native form, keeping what was typed.
- Existing boards with more than 100 members keep them; they cannot take more.

Binding docs: <https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/>

## Review of the guided command limit (60 per minute per member)

- It is atomic: the timestamps are saved by the same revision-guarded update as the command.
- Rejected commands do not count, and this stays. Counting them would mean writing the
  session on every failure, which advances nothing but makes other people's commands
  conflict, and a busy meeting produces honest conflicts. The cost is that invalid or stale
  commands are unlimited and each still reads the session.
- Rejoining from a new browser gives a new member and a new allowance. The join limit and
  the member cap now bound how often and how many.
- Expired timestamps of other members used to stay in the stored session. They are now
  dropped on each recorded command.

## Known gaps

- Deleting a note frees its slot in the note limit (`app/data/limits.ts`). Concurrent posts
  can no longer exceed it: the count is part of the INSERT.
- Anyone with a board link can fill it to 100 with made-up names (about two minutes from one
  address). Nothing removes members, so new people are then kept out for good. Existing
  members are unaffected. A passcode (#10) narrows who can do this; letting the facilitator
  remove members would undo it.
- Someone with many addresses can still create many boards.
- Local development shares one bucket for every request, so running many browser scripts in
  one minute can hit the create limit.
