import { sql, type Database } from "remix/data-table";
import { members } from "../../data/tables.ts";
import { MAX_BOARD_MEMBERS, MAX_MEMBER_NAME_LENGTH } from "../../data/limits.ts";
import { memberNameKey } from "./name-key.ts";
import { isAvatarKey } from "../../data/avatars.ts";

export type MemberRole = "organiser" | "participant";

/** Another member of this board already has this name (compared after normalising). */
export class MemberNameTakenError extends Error {
  constructor() {
    super("That name is already used on this board");
    this.name = "MemberNameTakenError";
  }
}

export class BoardFullError extends Error {
  constructor() {
    super("This board has as many members as it can take");
    this.name = "BoardFullError";
  }
}

/**
 * Names are unique per board by their normalised key; the database enforces it with a unique
 * index, so two simultaneous joins cannot both win. A failed insert is only reported as a taken
 * name if a member with that key really exists; any other failure is rethrown unchanged.
 * Only this function writes members, which is what keeps name_key filled in.
 */
export async function insertMember(
  db: Database,
  input: {
    boardId: string;
    displayName: string;
    role: MemberRole;
    /** A key from data/avatars.ts; anything else is stored as no avatar. */
    avatar?: string | null;
  },
) {
  // The CHECK cannot reject whitespace-only names, so trim here as well as in the form.
  let displayName = input.displayName.trim();
  let nameKey = memberNameKey(displayName);
  // e.g. a name made only of zero-width characters: not empty to trim(), invisible to people.
  if (nameKey === "") {
    throw new Error("A member name must contain a visible character");
  }
  if (displayName.length > MAX_MEMBER_NAME_LENGTH) {
    throw new Error("A member name is too long");
  }

  let avatar = isAvatarKey(input.avatar) ? input.avatar : null;

  let id: string = crypto.randomUUID();
  let inserted;
  try {
    // One statement, so simultaneous joins cannot overshoot the member cap, and no separate
    // read that could fail after the member was already added.
    // Without an avatar the column is left out, so the insert also works on a schema from
    // before 0014 (the migration tests replay older schemas with this code).
    inserted = await db.exec(
      avatar === null
        ? sql`INSERT INTO members (id, board_id, display_name, name_key, role)
          SELECT ${id}, ${input.boardId}, ${displayName}, ${nameKey}, ${input.role}
          WHERE (SELECT COUNT(*) FROM members WHERE board_id = ${input.boardId}) < ${MAX_BOARD_MEMBERS}
          RETURNING id`
        : sql`INSERT INTO members (id, board_id, display_name, name_key, role, avatar)
          SELECT ${id}, ${input.boardId}, ${displayName}, ${nameKey}, ${input.role}, ${avatar}
          WHERE (SELECT COUNT(*) FROM members WHERE board_id = ${input.boardId}) < ${MAX_BOARD_MEMBERS}
          RETURNING id`,
    );
  } catch (error) {
    let clash = await db.findOne(members, {
      where: { board_id: input.boardId, name_key: nameKey },
    });
    if (clash) {
      throw new MemberNameTakenError();
    }
    throw error;
  }

  if (!inserted.rows?.length) {
    throw new BoardFullError();
  }
  return {
    id,
    board_id: input.boardId,
    display_name: displayName,
    name_key: nameKey,
    role: input.role,
    avatar,
  };
}

export async function findMember(db: Database, id: string) {
  return db.find(members, id);
}

export async function listMembers(db: Database, boardId: string) {
  return db.findMany(members, { where: { board_id: boardId } });
}
