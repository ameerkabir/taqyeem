// Keeps the workspace up to date with what other people do.
import { routes } from "../../../routes.ts";
import type { ViewerPayload } from "../payload.ts";
import {
  isNotMemberResponse,
  isPasscodeRequiredResponse,
} from "./command-outcome.ts";
import { startLiveUpdates } from "./live-updates.ts";
import { startPolling } from "./page-lifecycle.ts";
import {
  translatorFor,
  type Connection,
  type WorkspaceContext,
} from "./workspace-state.ts";

/** The server answered, so drop the "connection interrupted" notice. */
function clearInterrupted(context: WorkspaceContext): void {
  if (context.state.status === translatorFor(context).t("guided.reconnecting")) {
    context.state.status = "";
    context.update();
  }
}

/**
 * Asks for the session with an ETag of the current revision and adopts a newer one.
 * @param announce Show "updated" even when nothing changed (after reconnecting).
 */
export async function refreshSession(
  context: WorkspaceContext,
  announce = false,
): Promise<void> {
  let { state, signal } = context;
  let { t } = translatorFor(context);
  try {
    let { board, memberId, revision } = state.data;
    let response = await fetch(
      routes.sessionState.href({ boardId: board.id }),
      {
        cache: "no-store",
        headers: {
          Accept: "application/json",
          "If-None-Match": `"guided:${board.id}:${memberId}:${revision}"`,
        },
        signal,
      },
    );
    if (response.status === 304) {
      clearInterrupted(context);
      return;
    }
    // Access ended, so stop showing the board. Drafts stay in this tab's storage.
    if (isPasscodeRequiredResponse(response)) {
      location.assign(routes.passcode.index.href({ boardId: board.id }));
      return;
    }
    // The board was deleted: the board address now says so.
    if (response.status === 404) {
      location.assign(routes.board.href({ boardId: board.id }));
      return;
    }
    if (isNotMemberResponse(response)) {
      state.needsJoin = true;
      state.error = t("access.joinBoard");
      state.status = "";
      context.update();
      return;
    }
    if (!response.ok) {
      throw new Error();
    }
    let next: ViewerPayload = await response.json();
    clearInterrupted(context);
    if (!state.pending && next.revision >= state.data.revision) {
      let changed = next.revision !== state.data.revision;
      state.data = next;
      if (changed || announce) {
        state.status = t("guided.updated");
        context.update();
      }
    }
  } catch {
    if (!signal.aborted) {
      state.status = t("guided.reconnecting");
      context.update();
    }
  }
}

/** Starts polling, plus the live socket that asks for a refresh sooner. */
export function startSync(context: WorkspaceContext): void {
  let { state, signal } = context;
  startPolling(
    signal,
    (afterReconnect) => void refreshSession(context, afterReconnect),
    () =>
      !state.pending &&
      !state.needsJoin &&
      document.visibilityState === "visible",
  );
  let liveUrl = new URL(
    `${routes.board.href({ boardId: state.data.board.id })}/live`,
    location.href,
  );
  liveUrl.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  // The socket's own view, overruled while the browser says it is offline.
  let live: Connection = "connected";
  let showConnection = () => {
    let next: Connection = navigator.onLine === false ? "offline" : live;
    if (state.connection !== next) {
      state.connection = next;
      context.update();
    }
  };
  showConnection();
  // Back online shows the socket's own view: a socket that dropped meanwhile has
  // said so, and one that only looks alive is caught by its heartbeat.
  window.addEventListener("offline", showConnection, { signal });
  window.addEventListener("online", showConnection, { signal });
  let reconnectNow = startLiveUpdates({
    signal,
    url: liveUrl.href,
    onStatus(status) {
      live = status;
      showConnection();
    },
    onRevision(revision) {
      if (revision > state.data.revision && !state.pending && !state.needsJoin) {
        void refreshSession(context);
      }
    },
    onAccessEnded() {
      void refreshSession(context);
    },
    onReconnect() {
      if (!state.pending && !state.needsJoin) {
        void refreshSession(context, true);
      }
    },
  });
  // Phones drop sockets in the background, so don't wait out the retry delay.
  window.addEventListener("online", reconnectNow, { signal });
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.visibilityState !== "visible") {
        return;
      }
      reconnectNow();
      if (!state.pending && !state.needsJoin) {
        void refreshSession(context);
      }
    },
    { signal },
  );
}
