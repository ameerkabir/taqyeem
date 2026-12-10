import { css, type Handle } from "remix/component";
import { isolate } from "../../i18n/translator.ts";
import type { I18n } from "../../middleware/locale.ts";
import { routes } from "../../routes.ts";
import { Document } from "../document.tsx";
import { errorStyle, hintStyle, pageStyle, panelStyle, submitStyle, titleStyle } from "../new-board/styles.ts";

const headingStyle = css({ fontSize: "1.1rem", margin: "1.5rem 0 0.25rem" });
const checkStyle = css({ display: "flex", gap: "0.5rem", alignItems: "center", minHeight: "44px" });

function Shell(handle: Handle<{ i18n: I18n; title: string; children?: any }>) {
  return () => {
    let { i18n, title, children } = handle.props;
    let { t } = i18n;
    return (
      <Document i18n={i18n} title={t("page.title", { title, suffix: t("app.name") })}>
        <main mix={pageStyle}>
          <section mix={panelStyle} aria-labelledby="account-settings-title">
            <a href={routes.myBoards.href()}>{t("account.boards.title")}</a>
            <h1 id="account-settings-title" mix={titleStyle}>
              {title}
            </h1>
            {children}
          </section>
        </main>
      </Document>
    );
  };
}

export function AccountPage(handle: Handle<{ i18n: I18n; email: string; error?: string }>) {
  return () => {
    let { i18n, email, error } = handle.props;
    let { t } = i18n;
    return (
      <Shell i18n={i18n} title={t("account.settings.title")}>
        <p mix={hintStyle}>{t("account.boards.signedInAs", { email: isolate(email) })}</p>

        <h2 mix={headingStyle}>{t("account.export.heading")}</h2>
        <p mix={hintStyle}>{t("account.export.body")}</p>
        <a href={routes.accountExport.href()} download>
          {t("account.export.link")}
        </a>

        <h2 mix={headingStyle}>{t("account.delete.heading")}</h2>
        <p id="delete-account-hint" mix={hintStyle}>
          {t("account.delete.body")}
        </p>
        <form method="post" action={routes.accountDelete.href()}>
          <label mix={checkStyle}>
            <input
              type="checkbox"
              name="confirm"
              value="yes"
              required
              aria-describedby={error ? "delete-account-hint delete-account-error" : "delete-account-hint"}
            />
            {t("account.delete.confirm")}
          </label>
          {error && (
            <p id="delete-account-error" role="alert" mix={errorStyle}>
              {error}
            </p>
          )}
          <button type="submit" mix={submitStyle}>
            {t("account.delete.submit")}
          </button>
        </form>
      </Shell>
    );
  };
}

export function AccountDeletedPage(handle: Handle<{ i18n: I18n }>) {
  return () => {
    let { i18n } = handle.props;
    let { t } = i18n;
    return (
      <Shell i18n={i18n} title={t("account.deleted.title")}>
        <p mix={hintStyle}>{t("account.deleted.body")}</p>
      </Shell>
    );
  };
}
