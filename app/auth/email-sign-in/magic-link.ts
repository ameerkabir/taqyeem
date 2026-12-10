// Sign-in links. Shaped after remix/auth's proposed magic-link provider (remix-run/remix#11964).
import { sha256, randomToken } from "./crypto.ts";
import { dropExpired, storeEntry, takeBySecret } from "./entries.ts";
import { checkSend, RESEND_INTERVAL_SECONDS, seconds, type Prepared, type ProviderOptions, type SendFailure } from "./send.ts";

export type LinkFailure = { ok: false; error: "invalid_token" | "expired_token" };

/** Longer than any token randomToken() makes; anything longer is refused unhashed. */
const MAX_TOKEN_LENGTH = 100;

export function createMagicLinkProvider(
  options: ProviderOptions & {
    /** Where links point; never derived from the request. */
    verifyUrl: string;
    lifetimeSeconds?: number;
  },
) {
  let { db, verifyUrl, lifetimeSeconds = 15 * 60, resendIntervalSeconds = RESEND_INTERVAL_SECONDS, now = seconds } = options;
  return {
    async prepare(
      rawEmail: unknown,
      returnTo: string | null,
    ): Promise<({ ok: true; email: string; url: string } & Prepared) | SendFailure> {
      let at = now();
      let checked = await checkSend(db, "magic-link", rawEmail, at, resendIntervalSeconds);
      if (!checked.ok) {
        return checked;
      }
      let token = randomToken();
      let url = new URL(verifyUrl);
      url.searchParams.set("token", token);
      let entry = {
        email: checked.email,
        secret: await sha256(token),
        return_to: returnTo,
        attempts: 0,
        created_at: at,
        expires_at: at + lifetimeSeconds,
      };
      return {
        ok: true,
        email: checked.email,
        url: url.href,
        async commit() {
          await dropExpired(db, at);
          await storeEntry(db, "magic-link", entry);
        },
      };
    },

    /** Uses up the link. The row is taken before it is checked, so a link works once. */
    async verify(token: unknown): Promise<{ ok: true; email: string; returnTo: string | null } | LinkFailure> {
      if (typeof token !== "string" || !token || token.length > MAX_TOKEN_LENGTH) {
        return { ok: false, error: "invalid_token" };
      }
      let entry = await takeBySecret(db, "magic-link", await sha256(token));
      if (!entry) {
        return { ok: false, error: "invalid_token" };
      }
      if (entry.expires_at <= now()) {
        return { ok: false, error: "expired_token" };
      }
      return { ok: true, email: entry.email, returnTo: entry.return_to };
    },
  };
}
