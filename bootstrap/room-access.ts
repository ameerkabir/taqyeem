// Which sockets a board's room may hold. Kept apart from the Durable Object so Node can test it.

export interface RoomSocket {
  send(message: string): void;
  close(code: number, reason: string): void;
  deserializeAttachment(): unknown;
}

/** The socket close code for "your access ended". */
export const ACCESS_ENDED = 4001;

export function socketVersion(socket: Pick<RoomSocket, "deserializeAttachment">): number {
  let attachment = socket.deserializeAttachment() as { version?: unknown } | null;
  return typeof attachment?.version === "number" ? attachment.version : 0;
}

/**
 * Closes every socket opened under a passcode version older than `version`. Each is told first,
 * because a close frame can take seconds to arrive.
 */
export function closeOlderThan(sockets: RoomSocket[], version: number): void {
  for (let socket of sockets) {
    if (socketVersion(socket) < version) {
      try {
        socket.send(JSON.stringify({ access: "ended" }));
        socket.close(ACCESS_ENDED, "access changed");
      } catch (error) {
        console.error(error);
      }
    }
  }
}
