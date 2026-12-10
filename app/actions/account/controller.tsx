// The account page: download your data, or delete the account (GDPR access and erasure).
import { createAction } from "remix/router";
import { routes } from "../../routes.ts";
import { AUTH_SESSION_KEY, loadAccount, requireAccount } from "../../middleware/account.ts";
import { sessionMemberIds } from "../../sessions.ts";
import { deleteAccount, personalData } from "../../models/accounts/personal-data.ts";
import { AccountDeletedPage, AccountPage } from "./page.tsx";

const noStore = { "Cache-Control": "no-store" };

export const accountAction = createAction(routes.account, {
  middleware: [loadAccount, requireAccount],
  handler(context) {
    return context.render(<AccountPage i18n={context.i18n} email={context.auth.identity.email} />, {
      headers: noStore,
    });
  },
});

/** Also works signed out, for the boards this browser holds. */
export const accountExportAction = createAction(routes.accountExport, {
  middleware: [loadAccount],
  async handler(context) {
    let account = context.auth.ok ? context.auth.identity : null;
    let data = await personalData(context.db, account, sessionMemberIds(context.session), new Date());
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        ...noStore,
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": 'attachment; filename="qul-rayak-my-data.json"',
      },
    });
  },
});

export const accountDeleteAction = createAction(routes.accountDelete, {
  middleware: [loadAccount, requireAccount],
  async handler(context) {
    let account = context.auth.identity;
    if ((await context.request.formData()).get("confirm") !== "yes") {
      return context.render(
        <AccountPage i18n={context.i18n} email={account.email} error={context.i18n.t("account.delete.confirmRequired")} />,
        { status: 400, headers: noStore },
      );
    }
    await deleteAccount(context.db, account);
    context.session.unset(AUTH_SESSION_KEY);
    context.session.regenerateId(true);
    return context.render(<AccountDeletedPage i18n={context.i18n} />, { headers: noStore });
  },
});
