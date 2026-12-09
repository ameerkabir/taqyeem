// Strict limits on wrong passcodes. One instance guards one board.
import { verifyPasscode } from "./hash.ts";

export const attemptLimits = {
  perAddress: 10,
  addressWindowMs: 10 * 60_000,
  perBoard: 100,
  boardWindowMs: 60 * 60_000,
};

export type PasscodeResult = "ok" | "wrong" | "limited";

/** Wrong attempts only. `address` is a fingerprint, not a network address. */
export interface AttemptStore {
  /** Failures at or after `since`; for one address, or for the whole board. */
  count(since: number, address?: string): number;
  record(address: string, at: number): void;
}

/**
 * Checks attempts one at a time. Without that, many guesses sent at once would all be
 * compared before any of them was recorded as wrong.
 */
export function createAttemptGuard(store: AttemptStore, now: () => number = Date.now) {
  let queue: Promise<unknown> = Promise.resolve();

  function limited(address: string) {
    let at = now();
    return (
      store.count(at - attemptLimits.addressWindowMs + 1, address) >= attemptLimits.perAddress ||
      store.count(at - attemptLimits.boardWindowMs + 1) >= attemptLimits.perBoard
    );
  }

  return function check(address: string, passcode: string, hash: string): Promise<PasscodeResult> {
    // Refused callers do not wait in line behind other people's checks.
    if (limited(address)) {
      return Promise.resolve("limited");
    }
    let result = queue.then(async (): Promise<PasscodeResult> => {
      if (limited(address)) {
        return "limited";
      }
      if (await verifyPasscode(passcode, hash)) {
        return "ok";
      }
      store.record(address, now());
      return "wrong";
    });
    queue = result.catch(() => {});
    return result;
  };
}

export function createMemoryAttemptStore(): AttemptStore {
  let failures: { address: string; at: number }[] = [];
  return {
    count: (since, address) =>
      failures.filter((f) => f.at >= since && (address === undefined || f.address === address))
        .length,
    record: (address, at) => void failures.push({ address, at }),
  };
}
