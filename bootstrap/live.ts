import type { BoardRoom } from "./board-room.ts";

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
  let boardId = match[1];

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
    return rooms.getByName(boardId).fetch(request);
  })();
}
