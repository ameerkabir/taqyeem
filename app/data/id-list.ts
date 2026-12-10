import { sql } from "remix/data-table";

/**
 * `WHERE id IN ${idList(ids)}` for any number of ids. They are bound as one JSON parameter,
 * since D1 allows at most 100 bound parameters per statement.
 */
export function idList(ids: readonly string[]) {
  return sql`(SELECT value FROM json_each(${JSON.stringify(ids)}))`;
}
