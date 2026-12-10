// Magic-link sign-in (spike). DB-only: the routes decide what to show and send.
import { sql, type Database } from "remix/data-table";

/** How long an emailed link works. */
export const LINK_LIFETIME_SECONDS = 15 * 60;
/** Links one address may be sent per hour, so the form cannot be used to flood an inbox. */
export const LINKS_PER_EMAIL_PER_HOUR = 5;

export interface Account {
  id: string;
  email: string;
}

/** Lower-cased and trimmed, or null when it cannot be an address. */
export function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  let email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

async function sha256(token: string): Promise<string> {
  let digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomToken(): string {
  let bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Stores a new link for `email` and returns its token, or null when the address has had
 * too many links this hour. Accounts are not looked up, so the answer reveals nothing.
 */
export async function createSignInLink(db: Database, email: string, now = Math.floor(Date.now() / 1000)) {
  let token = randomToken();
  let rows = await db.exec(sql`INSERT INTO sign_in_links (token_hash, email, created_at, expires_at)
    SELECT ${await sha256(token)}, ${email}, ${now}, ${now + LINK_LIFETIME_SECONDS}
    WHERE (SELECT count(*) FROM sign_in_links WHERE email = ${email} AND created_at > ${now - 3600}) < ${LINKS_PER_EMAIL_PER_HOUR}`);
  return rows.affectedRows === 1 ? token : null;
}

/**
 * Uses up a link and returns its account, creating the account on first sign-in.
 * Null for an unknown, expired or already used token. One UPDATE marks it used,
 * so two tabs racing the same link cannot both sign in.
 */
export async function consumeSignInLink(db: Database, token: string, now = Math.floor(Date.now() / 1000)): Promise<Account | null> {
  if (!token || token.length > 100) {
    return null;
  }
  let used = await db.exec(sql`UPDATE sign_in_links SET used_at = ${now}
    WHERE token_hash = ${await sha256(token)} AND used_at IS NULL AND expires_at > ${now}
    RETURNING email`);
  let email = (used.rows?.[0] as { email?: string } | undefined)?.email;
  if (!email) {
    return null;
  }
  await db.exec(sql`INSERT INTO accounts (id, email) VALUES (${crypto.randomUUID()}, ${email}) ON CONFLICT (email) DO NOTHING`);
  return findAccountByEmail(db, email);
}

async function findAccountByEmail(db: Database, email: string): Promise<Account | null> {
  let result = await db.exec(sql`SELECT id, email FROM accounts WHERE email = ${email}`);
  return (result.rows?.[0] as Account | undefined) ?? null;
}

export async function findAccount(db: Database, id: string): Promise<Account | null> {
  let result = await db.exec(sql`SELECT id, email FROM accounts WHERE id = ${id}`);
  return (result.rows?.[0] as Account | undefined) ?? null;
}

/** Links members to the account, unless another account already holds them. */
export async function linkMembers(db: Database, accountId: string, memberIds: string[]) {
  for (let id of memberIds) {
    await db.exec(sql`UPDATE members SET account_id = ${accountId} WHERE id = ${id} AND account_id IS NULL`);
  }
}

export interface AccountMembership {
  boardId: string;
  memberId: string;
}

export async function accountMemberships(db: Database, accountId: string): Promise<AccountMembership[]> {
  let result = await db.exec(sql`SELECT id AS memberId, board_id AS boardId FROM members WHERE account_id = ${accountId}`);
  return (result.rows ?? []) as unknown as AccountMembership[];
}

export interface BoardListing {
  boardId: string;
  title: string;
  status: string;
  role: "organiser" | "participant";
}

/** The boards behind these members, for the "My boards" list. */
export async function boardsForMembers(db: Database, memberIds: string[]): Promise<BoardListing[]> {
  let listings: BoardListing[] = [];
  for (let id of memberIds) {
    let result = await db.exec(sql`SELECT b.id AS boardId, b.title, b.status, m.role
      FROM members m JOIN boards b ON b.id = m.board_id WHERE m.id = ${id}`);
    let row = result.rows?.[0] as BoardListing | undefined;
    if (row) {
      listings.push(row);
    }
  }
  return listings.sort((a, b) => a.title.localeCompare(b.title));
}
