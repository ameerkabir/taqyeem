import { createCookie } from "remix/cookie";
import { session } from "remix/middleware/session";
import type { Database } from "remix/data-table";
import { createDatabaseSessionStorage } from "./session-storage.ts";

export function boardMemberSessionKey(boardId: string) {
  return `board-member:${boardId}`;
}

/** The member ids this browser holds, one per board. */
export function sessionMemberIds(session: { data: [Record<string, unknown>, unknown] }): string[] {
  let prefix = boardMemberSessionKey("");
  return Object.entries(session.data[0])
    .filter(([key, value]) => key.startsWith(prefix) && typeof value === "string")
    .map(([, value]) => value as string);
}

export function loadSession(secret: string | string[], db: Database) {
  const secrets = Array.isArray(secret) ? secret : [secret];
  if (!secrets.length || secrets.some((value) => !value)) {
    throw new Error("SESSION_SECRET is required");
  }

  let cookie = createCookie("taqyeem_session", {
    secrets,
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });

  return session(cookie, createDatabaseSessionStorage(db));
}
