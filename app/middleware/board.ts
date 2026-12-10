import {
  createContextKey,
  type Middleware,
  type RequestContext,
} from "remix/router";
import type { Board } from "../data/board.ts";
import { boardModelsContext } from "./models.ts";
import { isGuided, withGuidedStatus } from "../models/guided/policy.ts";
import { getI18n } from "./locale.ts";
import { boardAccessContext } from "./board-access.ts";
import { ACCESS_REASON_HEADER, PASSCODE_REQUIRED_REASON } from "../data/access.ts";
import { routes } from "../routes.ts";
import { redirect } from "remix/response/redirect";
import { noStore } from "../http/cache.ts";

export const boardContext = createContextKey<Board>();

export type BoardAccessErrorHandler = (
  context: Pick<RequestContext, "request" | "get">,
  message: string,
  status: number,
) => Response | Promise<Response>;

export const boardAccessError: BoardAccessErrorHandler = (
  context,
  message,
  status,
) => {
  if (context.request.headers.get("Accept")?.includes("application/json")) {
    return Response.json({ error: message }, { status });
  }
  return new Response(message, { status });
};

/**
 * What someone without the passcode gets. It says nothing about the board, and it never goes
 * through a route's own error page, which may show the title or the categories.
 */
function passcodeRequired(
  context: Pick<RequestContext, "request" | "get">,
  boardId: string,
) {
  let { request } = context;
  let wantsJson = request.headers.get("Accept")?.includes("application/json");
  // A native form post is a navigation, so it can be sent to the form too. A script's fetch
  // is not: it would follow the redirect and receive a page where it expects data.
  let navigation =
    request.method === "GET" ||
    request.method === "HEAD" ||
    request.headers.get("Sec-Fetch-Mode") === "navigate";
  if (navigation && !wantsJson) {
    let url = new URL(request.url);
    let section = url.searchParams.get("section") ?? url.searchParams.get("category");
    let href = routes.passcode.index.href({ boardId });
    return redirect(
      section && section.length <= 100 ? `${href}?${new URLSearchParams({ section })}` : href,
      303,
    );
  }
  let message = getI18n(context).t("passcode.required");
  let headers = {
    [ACCESS_REASON_HEADER]: PASSCODE_REQUIRED_REASON,
    ...noStore,
  };
  return wantsJson
    ? Response.json({ error: message }, { status: 403, headers })
    : new Response(message, { status: 403, headers });
}

/**
 * Every route that touches a board loads it here, so this is also where a board's passcode is
 * enforced: pages, fragments, JSON, posts, joining and the live socket.
 */
export function loadBoard(
  options: {
    boardId?: string;
    onError?: BoardAccessErrorHandler;
    /** Only the passcode form itself may set this. */
    withoutPasscode?: boolean;
  } = {},
): Middleware<{ key: typeof boardContext; value: Board; property: "board" }> {
  return async (context, next) => {
    let models = context.get(boardModelsContext);
    if (!models) {
      throw new Error("loadBoard requires loadBoardModels middleware");
    }

    let boardId = options.boardId ?? context.params.boardId;
    let board = boardId ? await models.getBoard(boardId) : null;
    if (!board) {
      return (options.onError ?? boardAccessError)(
        context,
        getI18n(context).t("access.boardNotFound"),
        404,
      );
    }

    let passcode = options.withoutPasscode ? null : await models.getPasscode(board.id);
    if (passcode?.hash) {
      let access = context.get(boardAccessContext);
      if (!access) {
        throw new Error("A board with a passcode requires loadBoardAccess middleware");
      }
      if (!(await access.permits(context.request, board.id, passcode.version))) {
        return passcodeRequired(context, board.id);
      }
    }

    board = withGuidedStatus(board, await models.getGuidedStatus(board.id));
    context.set(boardContext, board, { property: "board" });
    return next();
  };
}

/**
 * Guards the legacy status, voting and vote endpoints: a guided board changes those
 * through shared session commands instead.
 */
export function requireLegacyBoard(
  options: { onError?: BoardAccessErrorHandler } = {},
): Middleware {
  return (context, next) => {
    let board = context.get(boardContext);
    if (!board) {
      throw new Error("requireLegacyBoard requires loadBoard");
    }
    if (isGuided(board)) {
      return (options.onError ?? boardAccessError)(
        context,
        getI18n(context).t("guided.commandRequired"),
        409,
      );
    }
    return next();
  };
}
