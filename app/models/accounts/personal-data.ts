// What an account holder can download about themselves, and how the account is erased.
import { sql, type Database } from "remix/data-table";

export interface PersonalData {
  exportedAt: string;
  account: { email: string; createdAt: string } | null;
  boards: {
    boardId: string;
    title: string;
    role: string;
    displayName: string;
    avatar: string | null;
    linkedToAccount: boolean;
    notes: { text: string; postedWithoutName: boolean; createdAt: string }[];
  }[];
}

interface MemberRow {
  memberId: string;
  boardId: string;
  title: string;
  role: string;
  displayName: string;
  avatar: string | null;
  accountId: string | null;
}

/**
 * Everything stored about these members (this browser's and the account's), with the notes
 * they wrote. Other people's notes and names are left out: they are not this person's data.
 */
export async function personalData(
  db: Database,
  account: { id: string; email: string } | null,
  memberIds: string[],
  now = new Date(),
): Promise<PersonalData> {
  let ids = new Set(memberIds);
  if (account) {
    let linked = await db.exec(sql`SELECT id FROM members WHERE account_id = ${account.id}`);
    for (let row of (linked.rows ?? []) as { id: string }[]) {
      ids.add(row.id);
    }
  }
  let boards: PersonalData["boards"] = [];
  for (let id of ids) {
    let member = (await db.exec(sql`SELECT m.id AS memberId, m.board_id AS boardId, b.title, m.role,
        m.display_name AS displayName, m.avatar, m.account_id AS accountId
      FROM members m JOIN boards b ON b.id = m.board_id WHERE m.id = ${id}`)).rows?.[0] as MemberRow | undefined;
    if (!member) {
      continue;
    }
    let notes = (await db.exec(sql`SELECT body, is_anonymous, created_at FROM cards
      WHERE member_id = ${id} ORDER BY created_at, id`)).rows as { body: string; is_anonymous: number; created_at: string }[];
    boards.push({
      boardId: member.boardId,
      title: member.title,
      role: member.role,
      displayName: member.displayName,
      avatar: member.avatar,
      linkedToAccount: account !== null && member.accountId === account.id,
      notes: notes.map((note) => ({
        text: note.body,
        postedWithoutName: note.is_anonymous === 1,
        createdAt: note.created_at,
      })),
    });
  }
  let created = account
    ? ((await db.exec(sql`SELECT created_at FROM accounts WHERE id = ${account.id}`)).rows?.[0] as { created_at: number } | undefined)
    : undefined;
  return {
    exportedAt: now.toISOString(),
    account: account && created ? { email: account.email, createdAt: new Date(created.created_at * 1000).toISOString() } : null,
    boards: boards.sort((a, b) => a.title.localeCompare(b.title)),
  };
}

/**
 * Erases the account: its email, any pending sign-in codes and links, and its links to
 * board memberships. Boards and what was written on them stay, as they belong to the board.
 */
export async function deleteAccount(db: Database, account: { id: string; email: string }) {
  await db.exec(sql`UPDATE members SET account_id = NULL WHERE account_id = ${account.id}`);
  await db.exec(sql`DELETE FROM email_auth_entries WHERE email = ${account.email}`);
  await db.exec(sql`DELETE FROM accounts WHERE id = ${account.id}`);
}
