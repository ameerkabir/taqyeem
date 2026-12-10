import type { Handle } from "remix/component";
import { isolate } from "../../i18n/translator.ts";
import type { I18n } from "../../middleware/locale.ts";
import { routes } from "../../routes.ts";
import type { BoardListing } from "../../models/accounts/accounts.ts";
import { Document } from "../document.tsx";
import {
  errorStyle,
  fieldStyle,
  formStyle,
  hintStyle,
  inputStyle,
  pageStyle,
  panelStyle,
  submitStyle,
  titleStyle,
} from "../new-board/styles.ts";

function Shell(handle: Handle<{ i18n: I18n; title: string; children?: any }>) {
  return () => {
    let { i18n, title, children } = handle.props;
    let { t } = i18n;
    return (
      <Document i18n={i18n} title={t("page.title", { title, suffix: t("app.name") })}>
        <main mix={pageStyle}>
          <section mix={panelStyle} aria-labelledby="account-title">
            <a href={routes.home.href()}>{t("newBoard.back")}</a>
            <h1 id="account-title" mix={titleStyle}>
              {title}
            </h1>
            {children}
          </section>
        </main>
      </Document>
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
      <Shell i18n={i18n} title={t("account.signIn.title")}>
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
              maxLength={254}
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
      </Shell>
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
      <Shell i18n={i18n} title={t("account.code.title")}>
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
                pattern="[0-9 ]{6,7}"
                maxLength={7}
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
      </Shell>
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
        <Shell i18n={i18n} title={t("account.confirm.title")}>
          <p role="alert" mix={errorStyle}>
            {error ?? t("account.expired")}
          </p>
          <a href={routes.signIn.index.href()}>{t("account.send")}</a>
        </Shell>
      );
    }
    return (
      <Shell i18n={i18n} title={t("account.confirm.title")}>
        <p mix={hintStyle}>{t("account.confirm.body")}</p>
        <form method="post" action={routes.signInLink.action.href()} mix={formStyle}>
          <input type="hidden" name="token" value={token} />
          <button type="submit" mix={submitStyle}>
            {t("account.confirm.submit")}
          </button>
        </form>
      </Shell>
    );
  };
}

export function MyBoardsPage(
  handle: Handle<{ i18n: I18n; boards: BoardListing[]; email?: string }>,
) {
  return () => {
    let { i18n, boards, email } = handle.props;
    let { t } = i18n;
    return (
      <Shell i18n={i18n} title={t("account.boards.title")}>
        {boards.length === 0 ? (
          <p mix={hintStyle}>{t("account.boards.empty")}</p>
        ) : (
          <ul class="my-boards">
            {boards.map((board) => (
              <li key={board.boardId}>
                <a href={routes.board.href({ boardId: board.boardId })} dir="auto">
                  {board.title}
                </a>{" "}
                <span>
                  ·{" "}
                  {board.role === "organiser"
                    ? t("guided.facilitator")
                    : t("guided.participant")}
                </span>
              </li>
            ))}
          </ul>
        )}
        {email ? (
          <form method="post" action={routes.signOut.href()}>
            <p mix={hintStyle}>
              {t("account.boards.signedInAs", { email: isolate(email) })}
              {" · "}
              <a href={routes.account.href()}>{t("account.settings.title")}</a>
            </p>
            <button type="submit">{t("account.signOut")}</button>
          </form>
        ) : (
          <p mix={hintStyle}>
            {t("account.boards.signInPrompt")}{" "}
            <a href={routes.signIn.index.href()}>{t("account.signIn.title")}</a>
          </p>
        )}
      </Shell>
    );
  };
}
