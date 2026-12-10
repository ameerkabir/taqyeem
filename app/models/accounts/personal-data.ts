// What an account holder can download about themselves, and how the account is erased.
import { sql, type Database } from "remix/data-table";
import { idList } from "../../data/id-list.ts";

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

export interface MemberRow {
  memberId: string;
  boardId: string;
  title: string;
  role: string;
  displayName: string;
  avatar: string | null;
  accountId: string | null;
}

export interface NoteRow {
  memberId: string;
  body: string;
  is_anonymous: number;
  created_at: string;
}

type AccountRef = { id: string; email: string };

/** Shapes stored rows into the export. Pure, so the format is tested without a database. */
export function toPersonalData(
  account: (AccountRef & { createdAt: number }) | null,
  members: MemberRow[],
  notes: NoteRow[],
  now: Date,
): PersonalData {
  let boards = members.map((member) => ({
    boardId: member.boardId,
    title: member.title,
    role: member.role,
    displayName: member.displayName,
    avatar: member.avatar,
    linkedToAccount: account !== null && member.accountId === account.id,
    notes: notes
      .filter((note) => note.memberId === member.memberId)
      .map((note) => ({ text: note.body, postedWithoutName: note.is_anonymous === 1, createdAt: note.created_at })),
  }));
  return {
    exportedAt: now.toISOString(),
    account: account && { email: account.email, createdAt: new Date(account.createdAt * 1000).toISOString() },
    boards: boards.sort((a, b) => a.title.localeCompare(b.title)),
  };
}

/**
 * Everything stored about these members (this browser's and the account's), with the notes
 * they wrote. Other people's notes and names are left out: they are not this person's data.
 */
export async function personalData(
  db: Database,
  account: AccountRef | null,
  memberIds: readonly string[],
  now: Date,
): Promise<PersonalData> {
  let created = account
    ? ((await db.exec(sql`SELECT created_at FROM accounts WHERE id = ${account.id}`)).rows?.[0] as { created_at: number } | undefined)
    : undefined;
  let members = (await db.exec(sql`SELECT m.id AS memberId, m.board_id AS boardId, b.title, m.role,
      m.display_name AS displayName, m.avatar, m.account_id AS accountId
    FROM members m JOIN boards b ON b.id = m.board_id
    WHERE m.id IN ${idList(memberIds)} OR m.account_id = ${account?.id ?? null}`)).rows as unknown as MemberRow[];
  let notes = members.length
    ? ((await db.exec(sql`SELECT member_id AS memberId, body, is_anonymous, created_at FROM cards
        WHERE member_id IN ${idList(members.map((m) => m.memberId))} ORDER BY created_at, id`)).rows as unknown as NoteRow[])
    : [];
  return toPersonalData(account && created ? { ...account, createdAt: created.created_at } : null, members, notes, now);
}

/**
 * Erases the account: its email, any pending sign-in codes and links, and its links to board
 * memberships. Boards and what was written on them stay, as they belong to the board.
 *
 * D1 has no transactions, so the order matters. Pending credentials go first: removing them
 * is harmless to repeat. Then one statement deletes the account, and the foreign key
 * (ON DELETE SET NULL) unlinks its members in that same statement. A failure in between
 * leaves the account whole, and deleting again finishes the job.
 */
export async function deleteAccount(db: Database, account: AccountRef) {
  await db.exec(sql`DELETE FROM email_auth_entries WHERE email = ${account.email}`);
  await db.exec(sql`DELETE FROM accounts WHERE id = ${account.id}`);
}
