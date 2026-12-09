import type { Database } from "remix/data-table";
import { createContextKey, type Middleware } from "remix/router";

// Application contracts, independent of Cloudflare's generated binding types.
export interface AppConfig {
  readonly appEnv: string;
}

export type WaitUntil = (work: Promise<unknown>) => void;

export interface BoardEvents {
  changed(boardId: string, revision: number): Promise<void>;
}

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

export const boardEventsContext = createContextKey<BoardEvents>();

const silentBoardEvents: BoardEvents = {
  async changed() {},
};

export interface AppDependencies {
  db: Database;
  config: AppConfig;
  waitUntil: WaitUntil;
  boardEvents?: BoardEvents;
  /** The Worker always supplies these; tests and local scripts may leave them out. */
  rateLimits?: RateLimits;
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
  ]
> {
  return (context, next) => {
    context.set(databaseContext, db, { property: "db" });
    context.set(appConfigContext, config, { property: "config" });
    context.set(waitUntilContext, waitUntil, { property: "waitUntil" });
    context.set(boardEventsContext, boardEvents, { property: "boardEvents" });
    context.set(rateLimitsContext, rateLimits, { property: "rateLimits" });
    return next();
  };
}
