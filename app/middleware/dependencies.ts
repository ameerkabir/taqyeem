import type { Database } from "remix/data-table";
import { createContextKey, type Middleware } from "remix/router";
import { createLocalPasscodes } from "../models/passcodes/service.ts";

// Application contracts, independent of Cloudflare's generated binding types.
export interface AppConfig {
  readonly appEnv: string;
}

export type WaitUntil = (work: Promise<unknown>) => void;

export interface BoardEvents {
  changed(boardId: string, revision: number): Promise<void>;
  /** The passcode changed: close sockets opened under an older version. */
  accessChanged(boardId: string, version: number): Promise<void>;
  /** The board is gone: close its sockets and erase what its room stored. */
  deleted(boardId: string): Promise<void>;
}

export interface PasscodeService {
  hash(boardId: string, passcode: string): Promise<string>;
  /** Counts wrong attempts per board and address; `address` is the caller's network address. */
  verify(
    boardId: string,
    address: string,
    passcode: string,
    hash: string,
  ): Promise<"ok" | "wrong" | "limited">;
}

export const passcodesContext = createContextKey<PasscodeService>();

/** Each method records one attempt and answers whether it may proceed. */
export interface RateLimits {
  createBoard(address: string): Promise<boolean>;
  joinBoard(boardId: string, address: string): Promise<boolean>;
}

export const rateLimitsContext = createContextKey<RateLimits>();

const unlimited: RateLimits = {
  async createBoard() {
    return true;
  },
  async joinBoard() {
    return true;
  },
};

/** The sign-in email: one message with a link and a code, in the reader's language. */
export interface SignInMessage {
  to: string;
  link: string;
  code: string;
  locale: string;
}

export interface SignInMail {
  send(message: SignInMessage): Promise<void>;
}

/** Email sign-in is off unless the Worker supplies all of this. */
export interface EmailSignIn {
  /** The site's own address, e.g. https://qulrayak.com; links are built from it, never from Host. */
  appUrl: string;
  /** Key the stored code digests: the first signs, any verifies (as with session secrets). */
  codeSecrets: readonly [string, ...string[]];
  mail: SignInMail;
}

export const emailSignInContext = createContextKey<EmailSignIn | null>();

export const boardEventsContext = createContextKey<BoardEvents>();

const silentBoardEvents: BoardEvents = {
  async changed() {},
  async accessChanged() {},
  async deleted() {},
};

const localPasscodes = createLocalPasscodes();

export interface AppDependencies {
  db: Database;
  config: AppConfig;
  waitUntil: WaitUntil;
  boardEvents?: BoardEvents;
  /** The Worker always supplies these; tests and local scripts may leave them out. */
  rateLimits?: RateLimits;
  /** The Worker supplies the board's Durable Object; the default keeps limits in memory. */
  passcodes?: PasscodeService;
  emailSignIn?: EmailSignIn | null;
}

export const databaseContext = createContextKey<Database>();
export const appConfigContext = createContextKey<AppConfig>();
export const waitUntilContext = createContextKey<WaitUntil>();

export function loadAppDependencies({
  db,
  config,
  waitUntil,
  boardEvents = silentBoardEvents,
  rateLimits = unlimited,
  passcodes = localPasscodes,
  emailSignIn = null,
}: AppDependencies): Middleware<
  [
    { key: typeof databaseContext; value: Database; property: "db" },
    { key: typeof appConfigContext; value: AppConfig; property: "config" },
    { key: typeof waitUntilContext; value: WaitUntil; property: "waitUntil" },
    {
      key: typeof boardEventsContext;
      value: BoardEvents;
      property: "boardEvents";
    },
    {
      key: typeof rateLimitsContext;
      value: RateLimits;
      property: "rateLimits";
    },
    {
      key: typeof passcodesContext;
      value: PasscodeService;
      property: "passcodes";
    },
    {
      key: typeof emailSignInContext;
      value: EmailSignIn | null;
      property: "emailSignIn";
    },
  ]
> {
  return (context, next) => {
    context.set(databaseContext, db, { property: "db" });
    context.set(appConfigContext, config, { property: "config" });
    context.set(waitUntilContext, waitUntil, { property: "waitUntil" });
    context.set(boardEventsContext, boardEvents, { property: "boardEvents" });
    context.set(rateLimitsContext, rateLimits, { property: "rateLimits" });
    context.set(passcodesContext, passcodes, { property: "passcodes" });
    context.set(emailSignInContext, emailSignIn, { property: "emailSignIn" });
    return next();
  };
}
