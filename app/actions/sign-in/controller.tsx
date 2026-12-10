// Step one: ask for an email address and send the code and link.
import { createController } from "remix/router";
import { redirect } from "remix/response/redirect";
import { routes } from "../../routes.ts";
import { noStore } from "../../http/cache.ts";
import { sendSignIn } from "./flow.ts";
import { SignInPage } from "./pages.tsx";

export const signInController = createController(routes.signIn, {
  actions: {
    index(context) {
      let returnTo = context.url.searchParams.get("returnTo") ?? undefined;
      return context.render(<SignInPage i18n={context.i18n} returnTo={returnTo} />, { headers: noStore });
    },

    async action(context) {
      let { t, formatNumber } = context.i18n;
      let data = await context.request.formData();
      let email = data.get("email");
      let returnTo = data.get("returnTo");
      let page = (error: string, status: number, headers: Record<string, string> = {}) =>
        context.render(
          <SignInPage
            i18n={context.i18n}
            email={typeof email === "string" ? email : ""}
            returnTo={typeof returnTo === "string" ? returnTo : undefined}
            error={error}
          />,
          { status, headers: { ...noStore, ...headers } },
        );

      if (!context.emailSignIn) {
        return page(t("account.unavailable"), 503);
      }
      let sent = await sendSignIn(context, context.emailSignIn, email, typeof returnTo === "string" ? returnTo : null);
      if (sent.ok) {
        return redirect(routes.signInCode.index.href(), 303);
      }
      switch (sent.error) {
        case "invalid_email":
          return page(t("account.invalidEmail"), 400);
        case "send_failed":
          return page(t("account.sendFailed"), 502);
        case "rate_limited": {
          let wait = sent.retryAfter ?? 60;
          return page(t("account.resendWait", { seconds: formatNumber(wait) }), 429, { "Retry-After": String(wait) });
        }
      }
    },
  },
});
