// Who is signed in, for routes that care. Route middleware rather than router-wide:
// adding auth() to the router changes every route's context type.
import { auth, createSessionAuthScheme, requireAuth } from "remix/middleware/auth";
import { redirect } from "remix/response/redirect";
import { databaseContext } from "./dependencies.ts";
import { findAccount, type Account } from "../models/accounts/accounts.ts";
import { routes } from "../routes.ts";

/** Where the account id lives in the session. */
export const AUTH_SESSION_KEY = "auth";

/** Reads the signed-in account, if any, into `context.auth`. */
export const loadAccount = auth({
  schemes: [
    createSessionAuthScheme<Account, { accountId: string }>({
      read: (session) => (session.get(AUTH_SESSION_KEY) as { accountId: string } | undefined) ?? null,
      verify: (value, context) => findAccount(context.get(databaseContext)!, value.accountId),
      invalidate: (session) => session.unset(AUTH_SESSION_KEY),
    }),
  ],
});

/** Sends signed-out visitors to sign in, and back here afterwards. */
export const requireAccount = requireAuth<Account>({
  onFailure: (context) =>
    redirect(`${routes.signIn.index.href()}?${new URLSearchParams({ returnTo: context.url.pathname })}`, 303),
});
