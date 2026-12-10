import { sql, type Database } from "remix/data-table";
import { boardMemberSessionKey } from "../../sessions.ts";

/**
 * Permanently removes a board, if `organiserId` is its organiser. One statement: every table
 * that holds board data cascades from boards, and the guards that keep meeting records and
 * notes from being deleted stand down once the board row is gone. Deleting children first
 * would be refused by those guards.
 *
 * Browser sessions have no foreign key, so the board's membership entry is removed from them
 * afterwards.
 */
export async function deleteBoard(
  db: Database,
  boardId: string,
  organiserId: string,
): Promise<boolean> {
  let deleted = await db.exec(
    sql`DELETE FROM boards WHERE id = ${boardId} AND EXISTS (
          SELECT 1 FROM members
          WHERE id = ${organiserId} AND board_id = ${boardId} AND role = 'organiser'
        ) RETURNING id`,
  );
  if (!deleted.rows?.length) {
    return false;
  }
  // Session data is [values, flash]. A failure here leaves only two random ids, which lead
  // nowhere and expire with the session, so it does not turn a completed deletion into an error.
  let path = `$[0]."${boardMemberSessionKey(boardId)}"`;
  try {
    await db.exec(
      sql`UPDATE browser_sessions SET data = json_remove(data, ${path})
          WHERE json_extract(data, ${path}) IS NOT NULL`,
    );
  } catch (error) {
    console.error("Removing deleted board from sessions failed", error);
  }
  return true;
}
