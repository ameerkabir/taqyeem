import type { BoardRoom } from "./board-room.ts";
import { LIVE_BOARD_HEADER, LIVE_VERSION_HEADER } from "../app/data/access.ts";

// Returns null for every request that isn't the live path.
export function connectLive(
  request: Request,
  rooms: DurableObjectNamespace<BoardRoom>,
  authorize: (check: Request) => Promise<Response>,
): Promise<Response> | null {
  let url = new URL(request.url);
  let match = url.pathname.match(/^\/boards\/([^/]+)\/live$/);
  if (!match) {
    return null;
  }

  return (async () => {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response(null, { status: 426 });
    }
    // Cookies travel with sockets from other sites too, so check the origin.
    if (request.headers.get("Origin") !== url.origin) {
      return new Response(null, { status: 403 });
    }
    let access = await authorize(
      new Request(request.url, { headers: request.headers }),
    );
    if (access.status !== 204) {
      return access;
    }
    // Name the room from the board the router loaded, not the raw path: an escaped spelling
    // of the id must not open a second room that a passcode change would miss.
    let boardId = access.headers.get(LIVE_BOARD_HEADER);
    if (!boardId) {
      return new Response(null, { status: 403 });
    }
    let headers = new Headers(request.headers);
    // Overwrites anything the client sent.
    headers.set(LIVE_VERSION_HEADER, access.headers.get(LIVE_VERSION_HEADER) ?? "0");
    return rooms.getByName(boardId).fetch(new Request(request, { headers }));
  })();
}
