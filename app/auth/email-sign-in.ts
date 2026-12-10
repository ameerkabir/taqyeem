// Email sign-in by link or code (spike). Shaped after the email providers proposed for
// remix/auth in remix-run/remix#11964, so moving to them later is mostly an import swap:
// one live credential per address and method, typed failures instead of exceptions,
// links built from a configured URL rather than the request's Host.
import { sql, type Database } from "remix/data-table";

export type Clock = () => number;
const seconds: Clock = () => Math.floor(Date.now() / 1000);

export type SendFailure = { ok: false; error: "invalid_email" | "rate_limited"; retryAfter?: number };
export type LinkFailure = { ok: false; error: "invalid_token" | "expired_token" };
export type CodeFailure = { ok: false; error: "invalid_code" | "expired_code" | "too_many_attempts" };

/**
 * A conservative ASCII form, or null. Rejects quoting, `%`, `!` and other characters that
 * mail systems read differently, so one inbox cannot be spelled two ways.
 */
export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  let email = value.trim().toLowerCase();
  let match = /^([a-z0-9._+-]{1,64})@((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})$/.exec(email);
  if (!match || email.length > 254 || match[1].startsWith(".") || match[1].endsWith(".") || match[1].includes("..")) {
    return null;
  }
  return email;
}

async function sha256(text: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

async function hmac(secret: string, text: string): Promise<string> {
  let key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)));
}

function hex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let difference = 0;
  for (let i = 0; i < a.length; i++) {
    difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return difference === 0;
}

function randomToken(): string {
  let bytes = crypto.getRandomValues(new Uint8Array(32)); // 256 bits
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Six digits, uniformly: values past the largest multiple of a million are redrawn. */
function randomCode(): string {
  let limit = Math.floor(0xffffffff / 1_000_000) * 1_000_000;
  for (;;) {
    let [value] = crypto.getRandomValues(new Uint32Array(1));
    if (value < limit) {
      return String(value % 1_000_000).padStart(6, "0");
    }
  }
}

interface Entry {
  secret: string;
  email: string;
  return_to: string | null;
  attempts: number;
  created_at: number;
  expires_at: number;
}

/** A credential made but not yet stored: it replaces the live one only once the email went out. */
export interface Prepared {
  commit(): Promise<void>;
}

interface Options {
  db: Database;
  /** Between two sends to one address. */
  resendIntervalSeconds?: number;
  now?: Clock;
}

async function tooSoon(db: Database, provider: string, email: string, now: number, interval: number) {
  let row = (await db.exec(sql`SELECT created_at FROM email_auth_entries WHERE provider = ${provider} AND email = ${email}`)).rows?.[0] as
    | { created_at: number }
    | undefined;
  let wait = row ? row.created_at + interval - now : 0;
  return wait > 0 ? wait : 0;
}

async function store(db: Database, provider: string, email: string, entry: Omit<Entry, "email">) {
  // Expired credentials are useless; drop them whenever a new one is stored.
  await db.exec(sql`DELETE FROM email_auth_entries WHERE expires_at <= ${entry.created_at}`);
  await db.exec(sql`INSERT INTO email_auth_entries (provider, email, secret, return_to, attempts, created_at, expires_at)
    VALUES (${provider}, ${email}, ${entry.secret}, ${entry.return_to}, ${entry.attempts}, ${entry.created_at}, ${entry.expires_at})
    ON CONFLICT (provider, email) DO UPDATE SET secret = excluded.secret, return_to = excluded.return_to,
      attempts = excluded.attempts, created_at = excluded.created_at, expires_at = excluded.expires_at`);
}

export function createMagicLinkProvider(
  options: Options & {
    /** Where links point; never derived from the request. */
    verifyUrl: string;
    lifetimeSeconds?: number;
  },
) {
  let { db, verifyUrl, lifetimeSeconds = 15 * 60, resendIntervalSeconds = 60, now = seconds } = options;
  return {
    async prepare(
      rawEmail: unknown,
      returnTo: string | null,
    ): Promise<({ ok: true; email: string; url: string } & Prepared) | SendFailure> {
      let email = normalizeEmail(rawEmail);
      if (!email) {
        return { ok: false, error: "invalid_email" };
      }
      let at = now();
      let wait = await tooSoon(db, "magic-link", email, at, resendIntervalSeconds);
      if (wait) {
        return { ok: false, error: "rate_limited", retryAfter: wait };
      }
      let token = randomToken();
      let url = new URL(verifyUrl);
      url.searchParams.set("token", token);
      let secret = await sha256(token);
      return {
        ok: true,
        email,
        url: url.href,
        commit: () =>
          store(db, "magic-link", email, { secret, return_to: returnTo, attempts: 0, created_at: at, expires_at: at + lifetimeSeconds }),
      };
    },

    /** Uses up the link. The row is taken before it is checked, so a link works once. */
    async verify(token: unknown): Promise<{ ok: true; email: string; returnTo: string | null } | LinkFailure> {
      if (typeof token !== "string" || !token || token.length > 100) {
        return { ok: false, error: "invalid_token" };
      }
      let row = (await db.exec(sql`DELETE FROM email_auth_entries WHERE provider = 'magic-link' AND secret = ${await sha256(token)}
        RETURNING email, return_to, expires_at`)).rows?.[0] as Entry | undefined;
      if (!row) {
        return { ok: false, error: "invalid_token" };
      }
      if (row.expires_at <= now()) {
        return { ok: false, error: "expired_token" };
      }
      return { ok: true, email: row.email, returnTo: row.return_to };
    },
  };
}

export function createEmailCodeProvider(
  options: Options & {
    /** Keys the stored HMAC, so a database leak does not reveal codes. */
    secret: string;
    lifetimeSeconds?: number;
    maxAttempts?: number;
  },
) {
  let { db, secret, lifetimeSeconds = 10 * 60, maxAttempts = 3, resendIntervalSeconds = 60, now = seconds } = options;
  let digest = (email: string, code: string) => hmac(secret, `email-code\u0000${email}\u0000${code}`);
  return {
    async prepare(rawEmail: unknown): Promise<({ ok: true; email: string; code: string } & Prepared) | SendFailure> {
      let email = normalizeEmail(rawEmail);
      if (!email) {
        return { ok: false, error: "invalid_email" };
      }
      let at = now();
      let wait = await tooSoon(db, "email-code", email, at, resendIntervalSeconds);
      if (wait) {
        return { ok: false, error: "rate_limited", retryAfter: wait };
      }
      let code = randomCode();
      let stored = await digest(email, code);
      return {
        ok: true,
        email,
        code,
        commit: () => store(db, "email-code", email, { secret: stored, return_to: null, attempts: 0, created_at: at, expires_at: at + lifetimeSeconds }),
      };
    },

    /**
     * Checks a code. The row is taken first and put back only after a wrong guess with
     * tries left, so two requests at once cannot share one attempt.
     */
    async verify(rawEmail: unknown, rawCode: unknown): Promise<{ ok: true; email: string } | CodeFailure> {
      let email = normalizeEmail(rawEmail);
      let code = typeof rawCode === "string" ? rawCode.replace(/\s/g, "") : "";
      if (!email || !/^\d{6}$/.test(code)) {
        return { ok: false, error: "invalid_code" };
      }
      let row = (await db.exec(sql`DELETE FROM email_auth_entries WHERE provider = 'email-code' AND email = ${email}
        RETURNING secret, return_to, attempts, created_at, expires_at`)).rows?.[0] as Entry | undefined;
      if (!row) {
        return { ok: false, error: "invalid_code" };
      }
      if (row.expires_at <= now()) {
        return { ok: false, error: "expired_code" };
      }
      if (sameText(row.secret, await digest(email, code))) {
        return { ok: true, email };
      }
      let attempts = row.attempts + 1;
      if (attempts >= maxAttempts) {
        return { ok: false, error: "too_many_attempts" };
      }
      // Put it back unless a newer code was sent meanwhile.
      await db.exec(sql`INSERT INTO email_auth_entries (provider, email, secret, return_to, attempts, created_at, expires_at)
        VALUES ('email-code', ${email}, ${row.secret}, ${row.return_to}, ${attempts}, ${row.created_at}, ${row.expires_at})
        ON CONFLICT (provider, email) DO NOTHING`);
      return { ok: false, error: "invalid_code" };
    },
  };
}
