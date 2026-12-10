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

/** Sends a sign-in link. No provider is chosen yet (spike), so production has none. */
export interface SignInMail {
  send(message: { to: string; link: string; locale: string }): Promise<void>;
}

export const signInMailContext = createContextKey<SignInMail | null>();

// Outside production the link is logged, so the flow can be tried without an email provider.
const logSignInMail: SignInMail = {
  async send({ to, link }) {
    console.log(`[sign-in] link for ${to}: ${link}`);
  },
};

export const boardEventsContext = createContextKey<BoardEvents>();

const silentBoardEvents: BoardEvents = {
  async changed() {},
  async accessChanged() {},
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
  /** Sign-in email; defaults to logging the link outside production, none in production. */
  signInMail?: SignInMail | null;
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
  signInMail = config.appEnv === "production" ? null : logSignInMail,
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
      key: typeof signInMailContext;
      value: SignInMail | null;
      property: "signInMail";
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
    context.set(signInMailContext, signInMail, { property: "signInMail" });
    return next();
  };
}
