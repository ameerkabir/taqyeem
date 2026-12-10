// Email sign-in (spike), shared by the three sign-in routes. Codes and links come from
// app/auth/email-sign-in/, shaped after remix/auth's proposed email providers
// (remix-run/remix#11964). Once those ship, the routes keep their shape: verify, then
// completeAuth() rotates the session before the account is written into it, and auth()
// with a session scheme reads it back.
import { completeAuth } from "remix/auth";
import type { Database } from "remix/data-table";
import { redirect } from "remix/response/redirect";
import type { Session } from "remix/session";
import { createEmailCodeProvider } from "../../auth/email-sign-in/email-code.ts";
import { createMagicLinkProvider } from "../../auth/email-sign-in/magic-link.ts";
import type { SendFailure } from "../../auth/email-sign-in/send.ts";
import { safeReturnTo } from "../../i18n/return-to.ts";
import { AUTH_SESSION_KEY } from "../../middleware/account.ts";
import type { EmailSignIn } from "../../middleware/dependencies.ts";
import { accountMemberships, findOrCreateAccount, linkMembers } from "../../models/accounts/accounts.ts";
import type { AppContext } from "../../router.ts";
import { routes } from "../../routes.ts";
import { boardMemberSessionKey, sessionMemberIds } from "../../sessions.ts";

export const noStore = { "Cache-Control": "no-store" };

/** The address a code was sent to, and where to go after, between the two steps. */
const PENDING_KEY = "signIn:pending";

interface Pending {
  email: string;
  returnTo: string | null;
}

export function pendingSignIn(session: Session) {
  return session.get(PENDING_KEY) as Pending | undefined;
}

export function providers(db: Database, config: EmailSignIn) {
  return {
    link: createMagicLinkProvider({ db, verifyUrl: new URL(routes.signInLink.index.href(), config.appUrl).href }),
    code: createEmailCodeProvider({ db, secrets: config.codeSecrets }),
  };
}

export type SendResult = { ok: true } | SendFailure | { ok: false; error: "send_failed" };

/**
 * Sends one email holding both a link and a code. They replace any earlier ones for the
 * address only once the email went out, so a failed send leaves the last email working.
 */
export async function sendSignIn(context: AppContext, config: EmailSignIn, rawEmail: unknown, returnTo: string | null): Promise<SendResult> {
  let { link, code } = providers(context.db, config);
  let preparedLink = await link.prepare(rawEmail, returnTo && safeReturnTo(returnTo, context.url.origin));
  if (!preparedLink.ok) {
    return preparedLink;
  }
  let preparedCode = await code.prepare(rawEmail);
  if (!preparedCode.ok) {
    return preparedCode;
  }
  try {
    await config.mail.send({
      to: preparedLink.email,
      link: preparedLink.url,
      code: preparedCode.code,
      locale: context.i18n.locale,
    });
  } catch (error) {
    console.error("sign-in email failed", error);
    return { ok: false, error: "send_failed" };
  }
  await preparedLink.commit();
  await preparedCode.commit();
  context.session.set(PENDING_KEY, { email: preparedLink.email, returnTo } satisfies Pending);
  return { ok: true };
}

/** Both methods end here. */
export async function finishSignIn(context: AppContext, email: string, returnTo: string | null) {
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
  return redirect(afterSignIn(returnTo, context.url.origin), 303);
}

/** Where to land: the page that asked for sign-in, else My boards (rather than the home page). */
function afterSignIn(returnTo: string | null, origin: string) {
  let target = returnTo ? safeReturnTo(returnTo, origin) : "/";
  return target === "/" ? routes.myBoards.href() : target;
}
