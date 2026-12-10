import { css, type Handle } from "remix/component";
import type { I18n } from "../middleware/locale.ts";
import { routes } from "../routes.ts";
import { Document } from "./document.tsx";
import { hintStyle, pageStyle, panelStyle, titleStyle } from "./new-board/styles.ts";

const headingStyle = css({ fontSize: "1.1rem", margin: "1.25rem 0 0" });

// Every sentence here describes what the code does (docs/decisions/0011). Change one when the
// behaviour it describes changes; add nothing the code does not guarantee.
export function PrivacyPage(handle: Handle<{ i18n: I18n }>) {
  return () => {
    let { i18n } = handle.props;
    let { t } = i18n;
    return (
      <Document
        i18n={i18n}
        title={t("page.title", { title: t("privacy.heading"), suffix: t("app.name") })}
      >
        <main mix={pageStyle}>
          <article mix={panelStyle} aria-labelledby="privacy-title">
            <a href={routes.home.href()}>{t("newBoard.back")}</a>
            <h1 id="privacy-title" mix={titleStyle}>
              {t("privacy.heading")}
            </h1>

            <h2 mix={headingStyle}>{t("privacy.stored.heading")}</h2>
            <ul>
              <li>{t("privacy.stored.board")}</li>
              <li>{t("privacy.stored.names")}</li>
              <li>{t("privacy.stored.passcode")}</li>
              <li>{t("privacy.stored.address")}</li>
            </ul>

            <h2 mix={headingStyle}>{t("privacy.who.heading")}</h2>
            <ul>
              <li>{t("privacy.who.link")}</li>
              <li>{t("privacy.who.members")}</li>
              <li>{t("privacy.who.anonymous")}</li>
              <li>{t("privacy.who.operator")}</li>
            </ul>

            <h2 mix={headingStyle}>{t("privacy.account.heading")}</h2>
            <ul>
              <li>{t("privacy.account.email")}</li>
              <li>{t("privacy.account.codes")}</li>
              <li>{t("privacy.account.sender")}</li>
              <li>
                {t("privacy.account.rights")}{" "}
                <a href={routes.account.href()}>{t("account.settings.title")}</a>
              </li>
            </ul>

            <h2 mix={headingStyle}>{t("privacy.browser.heading")}</h2>
            <ul>
              <li>{t("privacy.browser.session")}</li>
              <li>{t("privacy.browser.passcode")}</li>
              <li>{t("privacy.browser.preferences")}</li>
              <li>{t("privacy.browser.drafts")}</li>
              <li>{t("privacy.browser.thirdParty")}</li>
            </ul>

            <h2 mix={headingStyle}>{t("privacy.delete.heading")}</h2>
            <ul>
              <li>{t("privacy.delete.note")}</li>
              <li>{t("privacy.delete.board")}</li>
              <li>{t("privacy.delete.member")}</li>
              <li>{t("privacy.delete.automatic")}</li>
            </ul>
            <p mix={hintStyle}>{t("privacy.delete.limits")}</p>
          </article>
        </main>
      </Document>
    );
  };
}
