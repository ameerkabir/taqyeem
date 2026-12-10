// Six-digit sign-in codes. Shaped after remix/auth's proposed email-code provider
// (remix-run/remix#11964).
import { normalizeEmail } from "./address.ts";
import { hmac, randomCode, readCode, sameText } from "./crypto.ts";
import { dropExpired, storeEntry, takeByEmail } from "./entries.ts";
import { checkSend, RESEND_INTERVAL_SECONDS, seconds, type Prepared, type ProviderOptions, type SendFailure } from "./send.ts";

export type CodeFailure = { ok: false; error: "invalid_code" | "expired_code" | "too_many_attempts" };

export function createEmailCodeProvider(
  options: ProviderOptions & {
    /**
     * Key the stored HMAC, so a database leak does not reveal codes. The first signs new
     * codes; any of them verifies, so codes sent just before a secret rotation still work.
     */
    secrets: readonly [string, ...string[]];
    lifetimeSeconds?: number;
    maxAttempts?: number;
  },
) {
  let { db, secrets, lifetimeSeconds = 10 * 60, maxAttempts = 3, resendIntervalSeconds = RESEND_INTERVAL_SECONDS, now = seconds } = options;
  let digest = (secret: string, email: string, code: string) => hmac(secret, `email-code\u0000${email}\u0000${code}`);
  let matches = async (stored: string, email: string, code: string) => {
    for (let secret of secrets) {
      if (sameText(stored, await digest(secret, email, code))) {
        return true;
      }
    }
    return false;
  };

  return {
    async prepare(rawEmail: unknown): Promise<({ ok: true; email: string; code: string } & Prepared) | SendFailure> {
      let at = now();
      let checked = await checkSend(db, "email-code", rawEmail, at, resendIntervalSeconds);
      if (!checked.ok) {
        return checked;
      }
      let code = randomCode();
      let entry = {
        email: checked.email,
        secret: await digest(secrets[0], checked.email, code),
        return_to: null,
        attempts: 0,
        created_at: at,
        expires_at: at + lifetimeSeconds,
      };
      return {
        ok: true,
        email: checked.email,
        code,
        async commit() {
          await dropExpired(db, at);
          await storeEntry(db, "email-code", entry);
        },
      };
    },

    /**
     * Checks a code. The row is taken first and put back only after a wrong guess with
     * tries left, so two requests at once cannot share one attempt.
     */
    async verify(rawEmail: unknown, rawCode: unknown): Promise<{ ok: true; email: string } | CodeFailure> {
      let email = normalizeEmail(rawEmail);
      let code = readCode(rawCode);
      if (!email || !code) {
        return { ok: false, error: "invalid_code" };
      }
      let entry = await takeByEmail(db, "email-code", email);
      if (!entry) {
        return { ok: false, error: "invalid_code" };
      }
      if (entry.expires_at <= now()) {
        return { ok: false, error: "expired_code" };
      }
      if (await matches(entry.secret, email, code)) {
        return { ok: true, email };
      }
      let attempts = entry.attempts + 1;
      if (attempts >= maxAttempts) {
        return { ok: false, error: "too_many_attempts" };
      }
      // Put it back, unless a newer code was sent meanwhile.
      await storeEntry(db, "email-code", { ...entry, attempts }, true);
      return { ok: false, error: "invalid_code" };
    },
  };
}
