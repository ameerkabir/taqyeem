import { sql, type Database } from "remix/data-table";

export interface Account {
  id: string;
  email: string;
}

export async function findOrCreateAccount(db: Database, email: string): Promise<Account> {
  await db.exec(sql`INSERT INTO accounts (id, email) VALUES (${crypto.randomUUID()}, ${email}) ON CONFLICT (email) DO NOTHING`);
  return (await db.exec(sql`SELECT id, email FROM accounts WHERE email = ${email}`)).rows![0] as unknown as Account;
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
