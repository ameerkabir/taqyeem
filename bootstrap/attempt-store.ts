import type { AttemptStore } from "../app/models/passcodes/attempts.ts";
import { attemptLimits } from "../app/models/passcodes/attempts.ts";

/** The part of a Durable Object's SQLite API this uses. */
export interface RoomSql {
  exec(query: string, ...bindings: unknown[]): { toArray(): Record<string, unknown>[] };
}

/** Wrong passcode attempts in the board room's own storage, so they survive eviction. */
export function createSqlAttemptStore(sql: RoomSql) {
  function ready() {
    sql.exec("CREATE TABLE IF NOT EXISTS failures (address TEXT NOT NULL, at INTEGER NOT NULL)");
  }
  let store: AttemptStore = {
    count(since, address) {
      ready();
      let rows =
        address === undefined
          ? sql.exec("SELECT COUNT(*) AS n FROM failures WHERE at >= ?", since).toArray()
          : sql
              .exec("SELECT COUNT(*) AS n FROM failures WHERE at >= ? AND address = ?", since, address)
              .toArray();
      return Number(rows[0].n);
    },
    record(address, at) {
      ready();
      sql.exec("INSERT INTO failures (address, at) VALUES (?, ?)", address, at);
    },
  };
  return {
    ...store,
    /** Drops failures too old to count. Returns when the next one expires, or null if none remain. */
    purge(now: number): number | null {
      ready();
      sql.exec("DELETE FROM failures WHERE at <= ?", now - attemptLimits.boardWindowMs);
      let oldest = sql.exec("SELECT MIN(at) AS at FROM failures").toArray()[0].at;
      return oldest === null ? null : Number(oldest) + attemptLimits.boardWindowMs;
    },
  };
}
