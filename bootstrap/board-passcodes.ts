import type { PasscodeService } from "../app/middleware/dependencies.ts";
import type { BoardRoom } from "./board-room.ts";

/** A one-way fingerprint, so the room never holds a network address. */
export async function addressFingerprint(boardId: string, address: string) {
  let digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${boardId}:${address}`),
  );
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function createBoardPasscodes(
  rooms: DurableObjectNamespace<BoardRoom>,
): PasscodeService {
  return {
    async hash(boardId, passcode) {
      return await rooms.getByName(boardId).hashPasscode(passcode);
    },
    async verify(boardId, address, passcode, hash) {
      let fingerprint = await addressFingerprint(boardId, address);
      return await rooms.getByName(boardId).verifyPasscode(fingerprint, passcode, hash);
    },
  };
}
