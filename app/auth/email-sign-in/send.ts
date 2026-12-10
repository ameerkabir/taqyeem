// What both sign-in methods share: the clock, the send failures, and the checks before a send.
import type { Database } from "remix/data-table";
import { normalizeEmail } from "./address.ts";
import { secondsUntilResend, type Method } from "./entries.ts";

export type Clock = () => number;
export const seconds: Clock = () => Math.floor(Date.now() / 1000);

/** Between two emails to one address. */
export const RESEND_INTERVAL_SECONDS = 60;

export type SendFailure = { ok: false; error: "invalid_email" | "rate_limited"; retryAfter?: number };

/** A credential made but not yet stored: it replaces the live one only once the email went out. */
export interface Prepared {
  commit(): Promise<void>;
}

export interface ProviderOptions {
  db: Database;
  resendIntervalSeconds?: number;
  now?: Clock;
}

/** The address, normalized, if it may be sent a new credential now. */
export async function checkSend(
  db: Database,
  method: Method,
  rawEmail: unknown,
  at: number,
  interval: number,
): Promise<{ ok: true; email: string } | SendFailure> {
  let email = normalizeEmail(rawEmail);
  if (!email) {
    return { ok: false, error: "invalid_email" };
  }
  let wait = await secondsUntilResend(db, method, email, at, interval);
  return wait ? { ok: false, error: "rate_limited", retryAfter: wait } : { ok: true, email };
}
