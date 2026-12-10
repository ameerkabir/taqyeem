import type { Handle } from "remix/component";
import { MAX_EMAIL_LENGTH } from "../../auth/email-sign-in/address.ts";
import { CODE_DIGITS } from "../../auth/email-sign-in/crypto.ts";
import { isolate } from "../../i18n/translator.ts";
import type { I18n } from "../../middleware/locale.ts";
import { routes } from "../../routes.ts";
import { PanelPage } from "../../ui/panel-page.tsx";
import { errorStyle, fieldStyle, formStyle, hintStyle, inputStyle, submitStyle } from "../../ui/panel-styles.ts";

/** The sign-in pages, which lead back home. */
function SignInPanel(handle: Handle<{ i18n: I18n; title: string; children?: any }>) {
  return () => {
    let { i18n, title, children } = handle.props;
    return (
      <PanelPage i18n={i18n} title={title} back={{ href: routes.home.href(), label: i18n.t("newBoard.back") }}>
        {children}
      </PanelPage>
    );
  };
}

/** Asks for an email address. */
export function SignInPage(
  handle: Handle<{ i18n: I18n; email?: string; returnTo?: string; error?: string }>,
) {
  return () => {
    let { i18n, email, returnTo, error } = handle.props;
    let { t } = i18n;
    return (
      <SignInPanel i18n={i18n} title={t("account.signIn.title")}>
        <p id="sign-in-hint" mix={hintStyle}>
          {t("account.signIn.intro")}
        </p>
        <form method="post" action={routes.signIn.action.href()} mix={formStyle}>
          <label mix={fieldStyle}>
            <span>{t("account.email")}</span>
            <input
              type="email"
              name="email"
              required
              maxLength={MAX_EMAIL_LENGTH}
              autoComplete="email"
              dir="ltr"
              value={email}
              aria-invalid={error ? "true" : undefined}
              aria-describedby={error ? "sign-in-hint sign-in-error" : "sign-in-hint"}
              mix={inputStyle}
            />
          </label>
          {returnTo && <input type="hidden" name="returnTo" value={returnTo} />}
          {error && (
            <p id="sign-in-error" role="alert" mix={errorStyle}>
              {error}
            </p>
          )}
          <button type="submit" mix={submitStyle}>
            {t("account.send")}
          </button>
        </form>
      </SignInPanel>
    );
  };
}

/**
 * After the email went out. The code is the sure way on phones: a link tapped in a mail
 * app often opens in that app's own browser, which would be signed in instead of this one.
 */
export function CodePage(
  handle: Handle<{ i18n: I18n; email: string; error?: string; restart?: boolean }>,
) {
  return () => {
    let { i18n, email, error, restart } = handle.props;
    let { t } = i18n;
    return (
      <SignInPanel i18n={i18n} title={t("account.code.title")}>
        <p id="code-hint" mix={hintStyle}>
          {t("account.code.intro", { email: isolate(email) })}
        </p>
        {!restart && (
          <form method="post" action={routes.signInCode.action.href()} mix={formStyle}>
            <label mix={fieldStyle}>
              <span>{t("account.code.label")}</span>
              <input
                type="text"
                name="code"
                required
                inputMode="numeric"
                pattern={`[0-9 ]{${CODE_DIGITS},${CODE_DIGITS + 1}}`}
                maxLength={CODE_DIGITS + 1}
                autoComplete="one-time-code"
                dir="ltr"
                aria-invalid={error ? "true" : undefined}
                aria-describedby={error ? "code-hint code-error" : "code-hint"}
                mix={inputStyle}
              />
            </label>
            {error && (
              <p id="code-error" role="alert" mix={errorStyle}>
                {error}
              </p>
            )}
            <button type="submit" mix={submitStyle}>
              {t("account.code.submit")}
            </button>
          </form>
        )}
        {restart && error && (
          <p role="alert" mix={errorStyle}>
            {error}
          </p>
        )}
        <a href={routes.signIn.index.href()}>{t("account.otherEmail")}</a>
      </SignInPanel>
    );
  };
}

/**
 * The emailed link lands here. Signing in takes a button press, because mail scanners
 * open links to check them and would otherwise use the link up first.
 */
export function ConfirmPage(handle: Handle<{ i18n: I18n; token?: string; error?: string }>) {
  return () => {
    let { i18n, token, error } = handle.props;
    let { t } = i18n;
    if (!token || error) {
      return (
        <SignInPanel i18n={i18n} title={t("account.confirm.title")}>
          <p role="alert" mix={errorStyle}>
            {error ?? t("account.expired")}
          </p>
          <a href={routes.signIn.index.href()}>{t("account.send")}</a>
        </SignInPanel>
      );
    }
    return (
      <SignInPanel i18n={i18n} title={t("account.confirm.title")}>
        <p mix={hintStyle}>{t("account.confirm.body")}</p>
        <form method="post" action={routes.signInLink.action.href()} mix={formStyle}>
          <input type="hidden" name="token" value={token} />
          <button type="submit" mix={submitStyle}>
            {t("account.confirm.submit")}
          </button>
        </form>
      </SignInPanel>
    );
  };
}
