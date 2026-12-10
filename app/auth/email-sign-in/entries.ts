// Storage for the live sign-in credential per address and method (email_auth_entries).
// Every function is one SQL statement, so none can be left half done.
import { sql, type Database } from "remix/data-table";

export type Method = "magic-link" | "email-code";

export interface Entry {
  email: string;
  secret: string;
  return_to: string | null;
  attempts: number;
  created_at: number;
  expires_at: number;
}

/** Seconds left before another email may go to this address, or 0. */
export async function secondsUntilResend(db: Database, method: Method, email: string, now: number, interval: number) {
  let row = (await db.exec(sql`SELECT created_at FROM email_auth_entries WHERE provider = ${method} AND email = ${email}`))
    .rows?.[0] as { created_at: number } | undefined;
  return row ? Math.max(0, row.created_at + interval - now) : 0;
}

/** Replaces the address's credential for this method; `keepNewer` leaves a newer one alone. */
export async function storeEntry(db: Database, method: Method, entry: Entry, keepNewer = false) {
  let insert = sql`INSERT INTO email_auth_entries (provider, email, secret, return_to, attempts, created_at, expires_at)
    VALUES (${method}, ${entry.email}, ${entry.secret}, ${entry.return_to}, ${entry.attempts}, ${entry.created_at}, ${entry.expires_at})`;
  await db.exec(
    keepNewer
      ? sql`${insert} ON CONFLICT (provider, email) DO NOTHING`
      : sql`${insert} ON CONFLICT (provider, email) DO UPDATE SET secret = excluded.secret, return_to = excluded.return_to,
          attempts = excluded.attempts, created_at = excluded.created_at, expires_at = excluded.expires_at`,
  );
}

/** Expired credentials are useless; dropped whenever a new one is stored. */
export async function dropExpired(db: Database, now: number) {
  await db.exec(sql`DELETE FROM email_auth_entries WHERE expires_at <= ${now}`);
}

/** Takes (deletes and returns) the entry holding this secret, so it can be used once. */
export async function takeBySecret(db: Database, method: Method, secret: string) {
  let result = await db.exec(sql`DELETE FROM email_auth_entries WHERE provider = ${method} AND secret = ${secret}
    RETURNING email, secret, return_to, attempts, created_at, expires_at`);
  return result.rows?.[0] as Entry | undefined;
}

/** Takes (deletes and returns) the address's entry for this method. */
export async function takeByEmail(db: Database, method: Method, email: string) {
  let result = await db.exec(sql`DELETE FROM email_auth_entries WHERE provider = ${method} AND email = ${email}
    RETURNING email, secret, return_to, attempts, created_at, expires_at`);
  return result.rows?.[0] as Entry | undefined;
}
