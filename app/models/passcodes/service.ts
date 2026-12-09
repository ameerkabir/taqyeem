import type { PasscodeService } from "../../middleware/dependencies.ts";
import { createAttemptGuard, createMemoryAttemptStore } from "./attempts.ts";
import { hashPasscode } from "./hash.ts";

/**
 * Hashing and attempt limits held in this process. Used by tests and anywhere without the
 * board's Durable Object; the Worker uses bootstrap/board-passcodes.ts.
 */
export function createLocalPasscodes(now?: () => number): PasscodeService {
  let guards = new Map<string, ReturnType<typeof createAttemptGuard>>();
  return {
    hash: (_boardId, passcode) => hashPasscode(passcode),
    verify(boardId, address, passcode, hash) {
      let guard = guards.get(boardId);
      if (!guard) {
        guard = createAttemptGuard(createMemoryAttemptStore(), now);
        guards.set(boardId, guard);
      }
      return guard(address, passcode, hash);
    },
  };
}
