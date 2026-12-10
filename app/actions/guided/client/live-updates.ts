import { HEARTBEAT_PING, HEARTBEAT_PONG } from "../../../data/access.ts";

const firstDelayMs = 1_000;
const longestDelayMs = 30_000;
/** How often an open socket is asked to show it still works. */
export const heartbeatEveryMs = 25_000;
/** How long the answer may take before the socket counts as dead. */
export const heartbeatTimeoutMs = 10_000;

/** Whether announcements are arriving. Offline is the browser's to say, not the socket's. */
export type LiveStatus = "connected" | "reconnecting";

interface LiveHandlers {
  /** A revision announced by the board's socket. */
  onRevision(revision: number): void;
  /** The socket is back after a drop, so announcements may have been missed. */
  onReconnect(): void;
  /** The board's access rules changed, so ask the server whether we may still see it. */
  onAccessEnded?(): void;
  /** The socket opened, or was lost and is being retried. */
  onStatus?(status: LiveStatus): void;
}

/**
 * Keeps one socket to the board open until `signal` aborts. A dropped socket is
 * reopened after 1s, then 2s, 4s and so on up to 30s. A socket that does not answer
 * the heartbeat counts as dropped, since phones can keep a dead one looking open.
 *
 * Returns a function that skips the wait when a retry is pending.
 */
export function startLiveUpdates(
  signal: AbortSignal,
  url: string,
  { onRevision, onReconnect, onAccessEnded, onStatus }: LiveHandlers,
  createSocket: (url: string) => WebSocket = (address) => {
    return new WebSocket(address);
  },
): () => void {
  if (signal.aborted) {
    return () => {};
  }
  let retry: ReturnType<typeof setTimeout> | undefined;
  let delay = firstDelayMs;
  let dropped = false;
  let stopCurrent = () => {};

  function connect() {
    retry = undefined;
    let socket = createSocket(url);
    let own = new AbortController();
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    let deadline: ReturnType<typeof setTimeout> | undefined;

    function stop() {
      own.abort();
      clearInterval(heartbeat);
      clearTimeout(deadline);
      try {
        socket.close();
      } catch {
        // Already closed.
      }
    }
    stopCurrent = stop;

    // A closed or silent socket ends here, once; its later events are ignored.
    function drop() {
      if (own.signal.aborted || signal.aborted) {
        return;
      }
      stop();
      dropped = true;
      onStatus?.("reconnecting");
      retry = setTimeout(connect, delay);
      delay = Math.min(delay * 2, longestDelayMs);
    }

    socket.addEventListener(
      "open",
      () => {
        delay = firstDelayMs;
        onStatus?.("connected");
        if (dropped) {
          dropped = false;
          onReconnect();
        }
        heartbeat = setInterval(() => {
          if (deadline !== undefined) {
            return;
          }
          try {
            socket.send(HEARTBEAT_PING);
          } catch {
            drop();
            return;
          }
          deadline = setTimeout(drop, heartbeatTimeoutMs);
        }, heartbeatEveryMs);
      },
      { signal: own.signal },
    );
    socket.addEventListener(
      "message",
      (event) => {
        // Anything arriving shows the socket works.
        clearTimeout(deadline);
        deadline = undefined;
        if (event.data === HEARTBEAT_PONG) {
          return;
        }
        try {
          const { revision, access } = JSON.parse(event.data);
          if (access === "ended") {
            onAccessEnded?.();
          }
          if (typeof revision === "number") {
            onRevision(revision);
          }
        } catch {
          // Ignore anything malformed; polling still runs.
        }
      },
      { signal: own.signal },
    );
    // A failed connection also ends in `close`.
    socket.addEventListener("close", drop, { signal: own.signal });
  }

  signal.addEventListener(
    "abort",
    () => {
      clearTimeout(retry);
      stopCurrent();
    },
    { once: true },
  );
  connect();
  return () => {
    if (retry === undefined || signal.aborted) {
      return;
    }
    clearTimeout(retry);
    connect();
  };
}
