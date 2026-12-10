// Email sign-in (spike). Codes and links come from app/auth/email-sign-in.ts, shaped after
// remix/auth's proposed email providers (remix-run/remix#11964). Once those ship, the routes
// keep their shape: verify, then completeAuth() rotates the session before the account
// is written into it, and auth() with a session scheme reads it back.
import { completeAuth } from "remix/auth";
import { auth, createSessionAuthScheme } from "remix/middleware/auth";
import { createAction, createController } from "remix/router";
import type { AppContext } from "../../router.ts";
import { redirect } from "remix/response/redirect";
import type { Session } from "remix/session";
import { routes } from "../../routes.ts";
import { databaseContext, type EmailSignIn } from "../../middleware/dependencies.ts";
import { boardMemberSessionKey } from "../../sessions.ts";
import { safeReturnTo } from "../../i18n/return-to.ts";
import { createEmailCodeProvider, createMagicLinkProvider } from "../../auth/email-sign-in.ts";
import {
  accountMemberships,
  boardsForMembers,
  findAccount,
  findOrCreateAccount,
  linkMembers,
  type Account,
} from "../../models/accounts/accounts.ts";
import type { Database } from "remix/data-table";
import { CodePage, ConfirmPage, MyBoardsPage, SignInPage } from "./pages.tsx";

/** Where the account id lives in the session; read back by loadAccount below. */
export const AUTH_SESSION_KEY = "auth";
/** The address a code was sent to, and where to go after, between the two steps. */
const PENDING_KEY = "signIn:pending";

const noStore = { "Cache-Control": "no-store" };
const memberPrefix = boardMemberSessionKey("");

/** The member ids this browser holds, one per board. */
function sessionMemberIds(session: Session): string[] {
  return Object.entries(session.data[0])
    .filter(([key, value]) => key.startsWith(memberPrefix) && typeof value === "string")
    .map(([, value]) => value as string);
}

function providers(db: Database, config: EmailSignIn) {
  return {
    link: createMagicLinkProvider({ db, verifyUrl: new URL(routes.signInLink.index.href(), config.appUrl).href }),
    code: createEmailCodeProvider({ db, secret: config.codeSecret }),
  };
}

/** Reads the signed-in account back from the session on the routes that use it. */
const loadAccount = auth({
  schemes: [
    createSessionAuthScheme<Account, { accountId: string }>({
      read: (session) => (session.get(AUTH_SESSION_KEY) as { accountId: string } | undefined) ?? null,
      verify: (value, context) => findAccount(context.get(databaseContext)!, value.accountId),
      invalidate: (session) => session.unset(AUTH_SESSION_KEY),
    }),
  ],
});

/** Both methods end here. */
async function finishSignIn(context: AppContext, email: string, returnTo: string | null) {
  let { db } = context;
  let account = await findOrCreateAccount(db, email);
  // Boards joined on this browser join the account, then the account's boards join this browser.
  await linkMembers(db, account.id, sessionMemberIds(context.session));
  let session = completeAuth(context);
  session.unset(PENDING_KEY);
  session.set(AUTH_SESSION_KEY, { accountId: account.id });
  for (let { boardId, memberId } of await accountMemberships(db, account.id)) {
    if (!session.get(boardMemberSessionKey(boardId))) {
      session.set(boardMemberSessionKey(boardId), memberId);
    }
  }
  let target = returnTo ? safeReturnTo(returnTo, context.url.origin) : routes.myBoards.href();
  return redirect(target === "/" ? routes.myBoards.href() : target, 303);
}

export const signInController = createController(routes.signIn, {
  actions: {
    index(context) {
      let returnTo = context.url.searchParams.get("returnTo") ?? undefined;
      return context.render(<SignInPage i18n={context.i18n} returnTo={returnTo} />, { headers: noStore });
    },

    async action(context) {
      let { t } = context.i18n;
      let data = await context.request.formData();
      let raw = data.get("email");
      let returnTo = data.get("returnTo");
      let page = (error: string, status: number, headers: Record<string, string> = {}) =>
        context.render(
          <SignInPage
            i18n={context.i18n}
            email={typeof raw === "string" ? raw : ""}
            returnTo={typeof returnTo === "string" ? returnTo : undefined}
            error={error}
          />,
          { status, headers: { ...noStore, ...headers } },
        );
      if (!context.emailSignIn) {
        return page(t("account.unavailable"), 503);
      }
      let { link, code } = providers(context.db, context.emailSignIn);
      let preparedLink = await link.prepare(raw, typeof returnTo === "string" ? safeReturnTo(returnTo, context.url.origin) : null);
      let preparedCode = preparedLink.ok ? await code.prepare(raw) : preparedLink;
      for (let prepared of [preparedLink, preparedCode]) {
        if (!prepared.ok) {
          return prepared.error === "invalid_email"
            ? page(t("account.invalidEmail"), 400)
            : page(t("account.resendWait", { seconds: context.i18n.formatNumber(prepared.retryAfter ?? 60) }), 429, {
                "Retry-After": String(prepared.retryAfter ?? 60),
              });
        }
      }
      if (!preparedLink.ok || !preparedCode.ok) {
        throw new Error("unreachable");
      }
      try {
        await context.emailSignIn.mail.send({
          to: preparedLink.email,
          link: preparedLink.url,
          code: preparedCode.code,
          locale: context.i18n.locale,
        });
      } catch (error) {
        console.error("sign-in email failed", error);
        return page(t("account.sendFailed"), 502);
      }
      // Only now do these replace any earlier link and code for the address.
      await preparedLink.commit();
      await preparedCode.commit();
      context.session.set(PENDING_KEY, {
        email: preparedLink.email,
        returnTo: typeof returnTo === "string" ? returnTo : null,
      });
      return redirect(routes.signInCode.index.href(), 303);
    },
  },
});

function pending(session: Session) {
  return session.get(PENDING_KEY) as { email: string; returnTo: string | null } | undefined;
}

export const signInCodeController = createController(routes.signInCode, {
  actions: {
    index(context) {
      let sent = pending(context.session);
      if (!sent) {
        return redirect(routes.signIn.index.href(), 303);
      }
      return context.render(<CodePage i18n={context.i18n} email={sent.email} />, { headers: noStore });
    },

    async action(context) {
      let sent = pending(context.session);
      if (!sent || !context.emailSignIn) {
        return redirect(routes.signIn.index.href(), 303);
      }
      let { t } = context.i18n;
      let result = await providers(context.db, context.emailSignIn).code.verify(
        sent.email,
        (await context.request.formData()).get("code"),
      );
      if (result.ok) {
        return finishSignIn(context, result.email, sent.returnTo);
      }
      let message = {
        invalid_code: t("account.code.invalid"),
        expired_code: t("account.code.expired"),
        too_many_attempts: t("account.code.tooMany"),
      }[result.error];
      return context.render(
        <CodePage i18n={context.i18n} email={sent.email} error={message} restart={result.error !== "invalid_code"} />,
        { status: 400, headers: noStore },
      );
    },
  },
});

export const signInLinkController = createController(routes.signInLink, {
  actions: {
    /**
     * Opening the link only shows a button. Mail scanners open links to check them, and
     * would otherwise use the link up before the person does.
     */
    index(context) {
      let token = context.url.searchParams.get("token") ?? undefined;
      return context.render(<ConfirmPage i18n={context.i18n} token={token} />, {
        headers: { ...noStore, "Referrer-Policy": "no-referrer" },
      });
    },

    async action(context) {
      let token = (await context.request.formData()).get("token");
      let result = context.emailSignIn
        ? await providers(context.db, context.emailSignIn).link.verify(token)
        : ({ ok: false, error: "invalid_token" } as const);
      if (!result.ok) {
        return context.render(<ConfirmPage i18n={context.i18n} />, { status: 400, headers: noStore });
      }
      return finishSignIn(context, result.email, result.returnTo);
    },
  },
});

export const signOutAction = createAction(routes.signOut, {
  handler(context) {
    // Board memberships stay with this browser, as they did before signing in.
    context.session.unset(AUTH_SESSION_KEY);
    context.session.regenerateId(true);
    return redirect(routes.myBoards.href(), 303);
  },
});

export const myBoardsAction = createAction(routes.myBoards, {
  middleware: [loadAccount],
  async handler(context) {
    let account = context.auth;
    let memberIds = sessionMemberIds(context.session);
    if (account.ok) {
      // Boards joined since signing in are added on the next visit here.
      await linkMembers(context.db, account.identity.id, memberIds);
    }
    let boards = await boardsForMembers(context.db, memberIds);
    return context.render(
      <MyBoardsPage i18n={context.i18n} boards={boards} email={account.ok ? account.identity.email : undefined} />,
      { headers: noStore },
    );
  },
});
