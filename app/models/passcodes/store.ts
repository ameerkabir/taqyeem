import { sql, type Database } from "remix/data-table";

export interface BoardPasscode {
  /** null once the passcode has been removed. */
  hash: string | null;
  /** Rises on every change; access cookies carry the one they were given for. */
  version: number;
}

/** null when the board has never had a passcode. */
export async function readPasscode(db: Database, boardId: string): Promise<BoardPasscode | null> {
  let row = (
    await db.exec(sql`SELECT hash, version FROM board_passcodes WHERE board_id = ${boardId}`)
  ).rows?.[0];
  return row
    ? { hash: row.hash === null ? null : String(row.hash), version: Number(row.version) }
    : null;
}

/** Sets, replaces or (with null) removes the passcode, and returns the new version. */
export async function writePasscode(
  db: Database,
  boardId: string,
  hash: string | null,
): Promise<number> {
  let result = await db.exec(
    sql`INSERT INTO board_passcodes (board_id, hash, version) VALUES (${boardId}, ${hash}, 1)
        ON CONFLICT (board_id) DO UPDATE SET hash = excluded.hash, version = board_passcodes.version + 1
        RETURNING version`,
  );
  return Number(result.rows?.[0].version);
}
