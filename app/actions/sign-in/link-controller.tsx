// The other way in: the link from the email.
import { createController } from "remix/router";
import { routes } from "../../routes.ts";
import { noStore } from "../../http/cache.ts";
import { finishSignIn, providers } from "./flow.ts";
import { ConfirmPage } from "./pages.tsx";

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
