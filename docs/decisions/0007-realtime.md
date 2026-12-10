# Live board updates with Durable Objects (#3)

#3 asked for this record as `0003-realtime.md`. That number is taken, so this is the
next free one.

## Decision

- One `BoardRoom` Durable Object per board (`getByName(boardId)`), using the WebSocket
  Hibernation API (`ctx.acceptWebSocket`).
- The socket carries only `{ "revision": n }`. The browser then reads the existing
  session route, so each viewer still gets only what they may see.
- `GET /boards/:boardId/live` is upgraded in `server.ts` before the router. The router is
  asked first whether the viewer is a board member, and the request must be same-origin.
- Guided commands, note add/edit/delete and joining announce after a successful save.
  An announcement never delays or fails the save.
- The client reconnects after 1s, doubling to 30s, retries at once when the tab becomes
  visible or the device is back online, and refreshes after reconnecting.
- D1 remains the source of truth. Polling every 2.5s remains as the fallback.
- `worker.ts` is the Worker entry, so that `server.ts` stays loadable by Node tests,
  which cannot import `cloudflare:workers`.

Membership is checked when the socket opens, not again while it stays open.

## Heartbeat and indicator (#17)

- Every 25s the browser sends `ping` on an open socket. The room answers `pong` through
  `setWebSocketAutoResponse`, so the object is not woken for it.
- No message within 10s counts as a drop: the socket is closed and the usual backoff
  starts. Any message counts as an answer. A dead socket is replaced within 35s.
- The header shows **Connected**, **Reconnecting…** or **Offline**. Offline comes from the
  browser's `offline` event; the other two come from the socket.
- The phone test script is `docs/testing/realtime.md`.

## Observed

| Check | Where | Result |
| --- | --- | --- |
| Server restart, no page reload | local `npm run preview`, desktop Chrome | socket reopened and received a later revision |
| Announcement delivery | deployed Worker, desktop | revision received on the socket |
| Updates between phone and desktop | deployed Worker | looked instant; latency not measured |
| Draft after backgrounding | Xiaomi (Android), Chrome | editor still open with the typed text |
| Notes added while backgrounded | Xiaomi (Android), Chrome | visible after returning and closing the editor |

## Not yet verified

- That the phone's socket itself recovered after backgrounding. Refresh or polling could
  explain the missed notes appearing.
- A backgrounded tab during a WhatsApp call, as #3 asks. The length of time away and the
  method (app switch, call or lock) were not recorded.
- Airplane mode or a network change on a phone.
- iOS Safari.
- That the object actually hibernated and then delivered.
- Behaviour with many members connected at once.

## Testing notes

- `npm run dev` reloads the page when the server returns, which hides whether the socket
  reconnected. Use `npm run preview`.
- Chrome's Network tab lists a socket only if it was recording when the socket opened.
- Local D1 errors (`Failed to get session commit token`) appeared while several dev
  servers shared `.wrangler/state`. The cause was not confirmed.

## Follow-ups

- Poll less often while the socket is healthy. Until then requests are not reduced.
- Presence is out of scope here (#18).
