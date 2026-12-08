import { readFileSync } from "node:fs";
import type { RateLimitBinding } from "../../bootstrap/rate-limits.ts";

/** The limit wrangler.jsonc configures for a rate-limit binding. */
export function configuredLimit(name: string) {
  let source = readFileSync(new URL("../../wrangler.jsonc", import.meta.url), "utf8")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/,(\s*[}\]])/g, "$1");
  let found = (JSON.parse(source).ratelimits as {
    name: string;
    simple: { limit: number; period: number };
  }[]).find((entry) => entry.name === name);
  if (!found) {
    throw new Error(`No rate limit named ${name} in wrangler.jsonc`);
  }
  return found.simple;
}

/** One window of the real binding: counts per key and records what it was asked. */
export function countingLimiter(limit: number) {
  let counts = new Map<string, number>();
  let keys: string[] = [];
  let binding: RateLimitBinding = {
    async limit({ key }) {
      keys.push(key);
      let count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return { success: count <= limit };
    },
  };
  return { binding, keys };
}
