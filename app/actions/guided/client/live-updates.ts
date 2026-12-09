const firstDelayMs = 1_000;
const longestDelayMs = 30_000;

interface LiveHandlers {
  /** A revision announced by the board's socket. */
  onRevision(revision: number): void;
  /** The socket is back after a drop, so announcements may have been missed. */
  onReconnect(): void;
  /** The board's access rules changed, so ask the server whether we may still see it. */
  onAccessEnded?(): void;
}

/**
 * Keeps one socket to the board open until `signal` aborts. A dropped socket is
 * reopened after 1s, then 2s, 4s and so on up to 30s.
 *
 * Returns a function that skips the wait when a retry is pending.
 */
export function startLiveUpdates(
  signal: AbortSignal,
  url: string,
  { onRevision, onReconnect, onAccessEnded }: LiveHandlers,
  createSocket: (url: string) => WebSocket = (address) => {
    return new WebSocket(address);
  },
): () => void {
  if (signal.aborted) {
    return () => {};
  }
  let socket: WebSocket;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let delay = firstDelayMs;
  let dropped = false;

  function connect() {
    retry = undefined;
    socket = createSocket(url);
    socket.addEventListener(
      "open",
      () => {
        delay = firstDelayMs;
        if (dropped) {
          dropped = false;
          onReconnect();
        }
      },
      { signal },
    );
    socket.addEventListener(
      "message",
      (event) => {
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
      { signal },
    );
    // A failed connection also ends in `close`, so this is the only retry point.
    socket.addEventListener(
      "close",
      () => {
        dropped = true;
        retry = setTimeout(connect, delay);
        delay = Math.min(delay * 2, longestDelayMs);
      },
      { signal },
    );
  }

  signal.addEventListener(
    "abort",
    () => {
      clearTimeout(retry);
      socket.close();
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
