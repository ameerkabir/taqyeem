// Step two: the six-digit code from the email.
import { createController } from "remix/router";
import { redirect } from "remix/response/redirect";
import { routes } from "../../routes.ts";
import { noStore } from "../../http/cache.ts";
import { finishSignIn, pendingSignIn, providers } from "./flow.ts";
import { CodePage } from "./pages.tsx";

export const signInCodeController = createController(routes.signInCode, {
  actions: {
    index(context) {
      let sent = pendingSignIn(context.session);
      if (!sent) {
        return redirect(routes.signIn.index.href(), 303);
      }
      return context.render(<CodePage i18n={context.i18n} email={sent.email} />, { headers: noStore });
    },

    async action(context) {
      let sent = pendingSignIn(context.session);
      if (!sent || !context.emailSignIn) {
        return redirect(routes.signIn.index.href(), 303);
      }
      let { t } = context.i18n;
      let code = (await context.request.formData()).get("code");
      let result = await providers(context.db, context.emailSignIn).code.verify(sent.email, code);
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
