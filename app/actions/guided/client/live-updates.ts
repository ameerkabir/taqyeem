import { HEARTBEAT_PING, HEARTBEAT_PONG } from "../../../data/access.ts";

const firstDelayMs = 1_000;
const longestDelayMs = 30_000;
/** How often an open socket is asked to show it still works. */
export const heartbeatEveryMs = 25_000;
/** How long the answer may take before the socket counts as dead. */
export const heartbeatTimeoutMs = 10_000;

/** Whether announcements are arriving. Offline is the browser's to say, not the socket's. */
export type LiveStatus = "connected" | "reconnecting";

/**
 * How long to wait before reopening after `failures` drops in a row:
 * 1s, then 2s, 4s and so on up to 30s.
 */
export function backoffDelay(failures: number): number {
  return Math.min(firstDelayMs * 2 ** Math.max(failures, 0), longestDelayMs);
}

export interface Heartbeat {
  /** Something arrived, so the socket works and the pending answer is not needed. */
  alive(): void;
  stop(): void;
}

/**
 * Pings an open socket every 25s and calls `onDead` when no message arrives within
 * 10s of a ping, since phones can keep a dead socket looking open.
 */
export function startHeartbeat(
  socket: Pick<WebSocket, "send">,
  onDead: () => void,
): Heartbeat {
  let deadline: ReturnType<typeof setTimeout> | undefined;
  let interval = setInterval(() => {
    if (deadline !== undefined) {
      return;
    }
    try {
      socket.send(HEARTBEAT_PING);
    } catch {
      onDead();
      return;
    }
    deadline = setTimeout(onDead, heartbeatTimeoutMs);
  }, heartbeatEveryMs);
  return {
    alive() {
      clearTimeout(deadline);
      deadline = undefined;
    },
    stop() {
      clearInterval(interval);
      clearTimeout(deadline);
      deadline = undefined;
    },
  };
}

export interface LiveOptions {
  /** Keeps the socket open until this aborts. */
  signal: AbortSignal;
  url: string;
  /** A revision announced by the board's socket. */
  onRevision(revision: number): void;
  /** The socket is back after a drop, so announcements may have been missed. */
  onReconnect(): void;
  /** The board's access rules changed, so ask the server whether we may still see it. */
  onAccessEnded?(): void;
  /** The socket opened, or was lost and is being retried. */
  onStatus?(status: LiveStatus): void;
  /** Opens the socket; tests pass a fake. */
  createSocket?(url: string): WebSocket;
}

/**
 * Keeps one socket to the board open until `signal` aborts. A dropped socket is
 * reopened after `backoffDelay`, and one that misses its heartbeat counts as dropped.
 *
 * Returns a function that skips the wait when a retry is pending.
 */
export function startLiveUpdates({
  signal,
  url,
  onRevision,
  onReconnect,
  onAccessEnded,
  onStatus,
  createSocket = (address) => new WebSocket(address),
}: LiveOptions): () => void {
  if (signal.aborted) {
    return () => {};
  }
  let retry: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let dropped = false;
  let stopCurrent = () => {};

  function connect() {
    retry = undefined;
    let socket = createSocket(url);
    let own = new AbortController();
    let heartbeat: Heartbeat | undefined;

    function stop() {
      own.abort();
      heartbeat?.stop();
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
      retry = setTimeout(connect, backoffDelay(failures));
      failures += 1;
    }

    socket.addEventListener(
      "open",
      () => {
        failures = 0;
        onStatus?.("connected");
        if (dropped) {
          dropped = false;
          onReconnect();
        }
        heartbeat = startHeartbeat(socket, drop);
      },
      { signal: own.signal },
    );
    socket.addEventListener(
      "message",
      (event) => {
        // Anything arriving shows the socket works.
        heartbeat?.alive();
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
