import type { PasscodeService } from "../app/middleware/dependencies.ts";
import type { BoardRoom } from "./board-room.ts";

/**
 * What the room stores in place of a network address. Keyed, because there are few enough
 * IPv4 addresses to recover one from a plain hash by trying them all.
 */
export async function addressFingerprint(secret: string, boardId: string, address: string) {
  let encoder = new TextEncoder();
  let key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  let digest = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`passcode-attempt:${boardId}:${address}`),
  );
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function createBoardPasscodes(
  rooms: DurableObjectNamespace<BoardRoom>,
  secret: string,
): PasscodeService {
  return {
    async hash(boardId, passcode) {
      return await rooms.getByName(boardId).hashPasscode(passcode);
    },
    async verify(boardId, address, passcode, hash) {
      let fingerprint = await addressFingerprint(secret, boardId, address);
      return await rooms.getByName(boardId).verifyPasscode(fingerprint, passcode, hash);
    },
  };
}
