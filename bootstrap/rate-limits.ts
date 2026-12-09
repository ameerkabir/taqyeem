import type { RateLimits } from "../app/middleware/dependencies.ts";

export interface RateLimitBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

/**
 * Adapts the Workers Rate Limiting bindings (limits live in wrangler.jsonc). Keys leave out the
 * hostname, so qulrayak.com and workers.dev share one allowance.
 *
 * These limits slow abuse and are not an access check, so a failing limiter lets the request
 * through rather than stopping a team from joining.
 */
export function createRateLimits(bindings: {
  createBoard: RateLimitBinding;
  joinBoard: RateLimitBinding;
}): RateLimits {
  async function allow(binding: RateLimitBinding, key: string) {
    try {
      return (await binding.limit({ key })).success;
    } catch (error) {
      console.error("Rate limiter unavailable", error);
      return true;
    }
  }
  return {
    createBoard: (address) => allow(bindings.createBoard, address),
    joinBoard: (boardId, address) => allow(bindings.joinBoard, `${boardId}:${address}`),
  };
}
