# Board deletion and the privacy page (#24)

## Deletion

- Facilitator only, at `/boards/:boardId/delete`: a page with a required checkbox, then a
  POST. It works without JavaScript and sits behind the passcode gate like every board route.
- One `DELETE` on `boards`, with the organiser check inside it. All board tables cascade,
  including guided sessions, command receipts, meeting records and passcodes. The guards on
  notes and meeting records allow this because the board row is already gone; deleting
  children first would be refused. D1 has no transactions here, so one statement matters.
- `browser_sessions` has no foreign key, so the board's entry is then removed from every
  session. Two random ids can still remain until a session expires: if that step fails, or if
  a request that loaded the session before the deletion saves it afterwards (for example a
  join in flight). They lead nowhere. The step reads the whole table, which is fine at the
  current size.
- The board's Durable Object erases its storage, tells open sockets and closes them. It keeps
  one number so that a socket authorised just before deletion is refused. An open page asks
  again, gets `404` and shows that the board is not found. If the room cannot be reached the
  deletion still succeeds; recorded attempts then expire by alarm.
- There is no undo and no soft delete.

A test scans every column of every table for the deleted board's ids, so a new table that
does not cascade fails it. `test:d1` repeats the deletion on real D1.

## Not reached by deletion

- Drafts in the `sessionStorage` of anyone's open tab, until the tab is closed.
- Copies people made (copied summary, print, screenshots).
- D1 Time Travel, which keeps restorable history for a period set by the plan
  (<https://developers.cloudflare.com/d1/reference/time-travel/>).
- Whatever Cloudflare logs. Workers Logs and traces are on (`wrangler.jsonc`, query strings
  redacted) and kept for Cloudflare's default 7 days
  (<https://developers.cloudflare.com/observability/pricing/>). They hold request headers,
  so network addresses and user agents. Cloudflare Web Analytics is injected at the edge.

## Privacy page

`/privacy` states only behaviour that exists in the code. Change it with the behaviour. It
names no retention period the code does not enforce, no controller, legal basis or contact;
those are for the owner to decide.
