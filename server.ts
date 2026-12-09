import type { Database } from "remix/data-table";
import { openDatabase } from "./bootstrap/database.ts";
import { createAppRouter, type AppRouterOptions } from "./app/router.ts";
import { resolveLocale } from "./app/i18n/resolve.ts";
import { createTranslator } from "./app/i18n/translator.ts";
import { createBoardEvents } from "./bootstrap/board-events.ts";
import { connectLive } from "./bootstrap/live.ts";
import { createRateLimits } from "./bootstrap/rate-limits.ts";
import { createBoardPasscodes } from "./bootstrap/board-passcodes.ts";
import { withSecurityHeaders } from "./bootstrap/security-headers.ts";

// Runtime values are narrowed here before entering the application.
export function createRequestOptions(
  env: Pick<
    Cloudflare.Env,
    "APP_ENV" | "SESSION_SECRET" | "CREATE_BOARD_LIMIT" | "JOIN_BOARD_LIMIT"
  >,
  ctx: Pick<ExecutionContext, "waitUntil">,
  db: Database,
): AppRouterOptions {
  if (!env.SESSION_SECRET) {
    throw new Error("SESSION_SECRET is required");
  }
  return {
    db,
    sessionSecret: env.SESSION_SECRET,
    config: { appEnv: env.APP_ENV },
    waitUntil: ctx.waitUntil.bind(ctx),
    rateLimits: createRateLimits({
      createBoard: env.CREATE_BOARD_LIMIT,
      joinBoard: env.JOIN_BOARD_LIMIT,
    }),
  };
}

async function respond(
  request: Request,
  env: Cloudflare.Env,
  ctx: ExecutionContext,
): Promise<Response> {
  try {
    let router = createAppRouter({
      ...createRequestOptions(env, ctx, openDatabase(env.DB)),
      boardEvents: createBoardEvents(env.BOARD_ROOM),
      passcodes: createBoardPasscodes(env.BOARD_ROOM, env.SESSION_SECRET),
    });

    let live = connectLive(request, env.BOARD_ROOM, (check) => {
      return router.fetch(check);
    });
    if (live) {
      return await live;
    }

    return await router.fetch(request);
  } catch (error) {
    console.error(error);
    // Outside the router: only Accept-Language is available here.
    let locale = resolveLocale({
      acceptLanguage: request.headers.get("Accept-Language"),
    });
    return new Response(createTranslator(locale).t("server.error"), {
      status: 500,
      headers: { "Content-Language": locale, "Cache-Control": "no-store" },
    });
  }
}

export default {
  async fetch(request, env, ctx) {
    return withSecurityHeaders(request, await respond(request, env, ctx));
  },
} satisfies ExportedHandler<Cloudflare.Env>;
