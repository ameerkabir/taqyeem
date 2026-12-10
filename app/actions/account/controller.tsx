// Magic-link sign-in (spike), built from remix/auth's credentials primitives:
// the emailed token is the credential, verifyCredentials() checks it and
// completeAuth() rotates the session before the account is written into it.
import { completeAuth, createCredentialsAuthProvider, verifyCredentials } from "remix/auth";
import { auth, createSessionAuthScheme } from "remix/middleware/auth";
import { createAction, createController } from "remix/router";
import { redirect } from "remix/response/redirect";
import type { Session } from "remix/session";
import { routes } from "../../routes.ts";
import { databaseContext } from "../../middleware/dependencies.ts";
import { boardMemberSessionKey } from "../../sessions.ts";
import {
  accountMemberships,
  boardsForMembers,
  consumeSignInLink,
  createSignInLink,
  findAccount,
  linkMembers,
  normalizeEmail,
  type Account,
} from "../../models/accounts/sign-in.ts";
import { ConfirmPage, MyBoardsPage, SignInPage } from "./pages.tsx";

/** Where the account id lives in the session; read back by the auth() scheme in router.ts. */
export const AUTH_SESSION_KEY = "auth";

const noStore = { "Cache-Control": "no-store" };
const memberPrefix = boardMemberSessionKey("");

/** The member ids this browser holds, one per board. */
function sessionMemberIds(session: Session): string[] {
  return Object.entries(session.data[0])
    .filter(([key, value]) => key.startsWith(memberPrefix) && typeof value === "string")
    .map(([, value]) => value as string);
}

const emailLink = createCredentialsAuthProvider<string, Account | null, "email-link">({
  name: "email-link",
  async parse(context) {
    let token = (await context.request.formData()).get("token");
    return typeof token === "string" ? token : "";
  },
  verify(token, context) {
    return consumeSignInLink(context.get(databaseContext)!, token);
  },
});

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

export const signInController = createController(routes.signIn, {
  actions: {
    index(context) {
      return context.render(<SignInPage i18n={context.i18n} />, { headers: noStore });
    },

    async action(context) {
      let { t } = context.i18n;
      let raw = (await context.request.formData()).get("email");
      let email = normalizeEmail(raw);
      let page = (props: { error?: string; sentTo?: string }, status = 200) =>
        context.render(
          <SignInPage i18n={context.i18n} email={typeof raw === "string" ? raw : ""} {...props} />,
          { status, headers: noStore },
        );
      if (!context.signInMail) {
        return page({ error: t("account.unavailable") }, 503);
      }
      if (!email) {
        return page({ error: t("account.invalidEmail") }, 400);
      }
      let token = await createSignInLink(context.db, email);
      if (!token) {
        return page({ error: t("account.limited") }, 429);
      }
      let link = new URL(routes.signInLink.index.href(), context.url.origin);
      link.searchParams.set("token", token);
      await context.signInMail.send({ to: email, link: link.href, locale: context.i18n.locale });
      return page({ sentTo: email });
    },
  },
});

export const signInLinkController = createController(routes.signInLink, {
  actions: {
    index(context) {
      let token = context.url.searchParams.get("token") ?? undefined;
      return context.render(<ConfirmPage i18n={context.i18n} token={token} />, {
        headers: { ...noStore, "Referrer-Policy": "no-referrer" },
      });
    },

    async action(context) {
      let account = await verifyCredentials(emailLink, context);
      if (!account) {
        return context.render(<ConfirmPage i18n={context.i18n} />, { status: 400, headers: noStore });
      }
      // Boards joined on this browser join the account, then the account's boards join this browser.
      await linkMembers(context.db, account.id, sessionMemberIds(context.session));
      let session = completeAuth(context);
      session.set(AUTH_SESSION_KEY, { accountId: account.id });
      for (let { boardId, memberId } of await accountMemberships(context.db, account.id)) {
        if (!session.get(boardMemberSessionKey(boardId))) {
          session.set(boardMemberSessionKey(boardId), memberId);
        }
      }
      return redirect(routes.myBoards.href(), 303);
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
    let auth = context.auth;
    let memberIds = sessionMemberIds(context.session);
    if (auth.ok) {
      // Boards joined since signing in are added on the next visit here.
      await linkMembers(context.db, auth.identity.id, memberIds);
    }
    let boards = await boardsForMembers(context.db, memberIds);
    return context.render(
      <MyBoardsPage i18n={context.i18n} boards={boards} email={auth.ok ? auth.identity.email : undefined} />,
      { headers: noStore },
    );
  },
});
