// Proof that this browser entered a board's current passcode (#10): a signed cookie scoped to
// the board's path, naming the board and the passcode version.
import { createCookie } from "remix/cookie";
import { createContextKey, type Middleware } from "remix/router";
import { routes } from "../routes.ts";

const lifetimeSeconds = 60 * 60 * 24 * 30;

export interface BoardAccess {
  permits(request: Request, boardId: string, version: number): Promise<boolean>;
  /** The Set-Cookie value that grants access to this version. */
  grant(request: Request, boardId: string, version: number): Promise<string>;
  /** The Set-Cookie value that removes this browser's access cookie for the board. */
  clear(request: Request, boardId: string): Promise<string>;
}

export const boardAccessContext = createContextKey<BoardAccess>();

export function createBoardAccess(secrets: string[], now: () => number = Date.now): BoardAccess {
  let cookie = createCookie("taqyeem_board", {
    secrets,
    httpOnly: true,
    sameSite: "lax",
    maxAge: lifetimeSeconds,
  });
  return {
    async permits(request, boardId, version) {
      let value = await cookie.parse(request.headers.get("Cookie"));
      if (!value) {
        return false;
      }
      // The signature is already checked; the expiry is checked here, not trusted to the browser.
      let [board, granted, expires] = value.split(":");
      return board === boardId && granted === String(version) && Number(expires) > now();
    },
    clear(request, boardId) {
      return cookie.serialize("", {
        path: routes.board.href({ boardId }),
        secure: new URL(request.url).protocol === "https:",
        maxAge: 0,
      });
    },
    grant(request, boardId, version) {
      return cookie.serialize(`${boardId}:${version}:${now() + lifetimeSeconds * 1000}`, {
        path: routes.board.href({ boardId }),
        secure: new URL(request.url).protocol === "https:",
      });
    },
  };
}

export function loadBoardAccess(
  secret: string | string[],
): Middleware<{ key: typeof boardAccessContext; value: BoardAccess; property: "boardAccess" }> {
  let access = createBoardAccess(Array.isArray(secret) ? secret : [secret]);
  return (context, next) => {
    context.set(boardAccessContext, access, { property: "boardAccess" });
    return next();
  };
}
