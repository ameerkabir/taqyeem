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
import { createCloudflareSignInMail, logSignInMail, type EmailBinding } from "./bootstrap/sign-in-mail.ts";
import type { EmailSignIn } from "./app/middleware/dependencies.ts";

type SignInEnv = Pick<Cloudflare.Env, "SESSION_SECRET"> &
  Partial<Pick<Cloudflare.Env, "APP_ENV" | "APP_URL" | "EMAIL_FROM">> &
  RotationEnv & { EMAIL?: EmailBinding };

/**
 * Email sign-in needs the site's address and a sender. Without the binding, development
 * logs the code and link; production turns sign-in off instead.
 */
export function emailSignInFrom(env: SignInEnv): EmailSignIn | null {
  if (!env.APP_URL) {
    return null;
  }
  let mail =
    env.EMAIL && env.EMAIL_FROM
      ? createCloudflareSignInMail(env.EMAIL, env.EMAIL_FROM)
      : env.APP_ENV === "production"
        ? null
        : logSignInMail;
  return mail ? { appUrl: env.APP_URL, codeSecrets: sessionSecrets(env), mail } : null;
}

/**
 * An optional secret, set only while rotating SESSION_SECRET (docs/decisions/0012-secret-rotation.md).
 * Not in wrangler.jsonc's required secrets, so it is not in the generated Env type.
 */
interface RotationEnv {
  SESSION_SECRET_PREVIOUS?: string;
}

/**
 * The keys that sign and verify cookies: the current secret signs, and the previous one,
 * while set, is still accepted so a rotation signs nobody out.
 */
export function sessionSecrets(
  env: Pick<Cloudflare.Env, "SESSION_SECRET"> & RotationEnv,
): [string, ...string[]] {
  if (!env.SESSION_SECRET) {
    throw new Error("SESSION_SECRET is required");
  }
  let previous = env.SESSION_SECRET_PREVIOUS?.trim();
  return previous && previous !== env.SESSION_SECRET
    ? [env.SESSION_SECRET, previous]
    : [env.SESSION_SECRET];
}

// Runtime values are narrowed here before entering the application.
export function createRequestOptions(
  env: Pick<
    Cloudflare.Env,
    "APP_ENV" | "SESSION_SECRET" | "CREATE_BOARD_LIMIT" | "JOIN_BOARD_LIMIT"
  > &
    Partial<Pick<Cloudflare.Env, "APP_URL" | "EMAIL_FROM" | "EMAIL">> &
    RotationEnv,
  ctx: Pick<ExecutionContext, "waitUntil">,
  db: Database,
): AppRouterOptions {
  return {
    db,
    sessionSecret: sessionSecrets(env),
    config: { appEnv: env.APP_ENV },
    emailSignIn: emailSignInFrom(env),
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
