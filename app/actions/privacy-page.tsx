import type { Handle } from "remix/component";
import type { I18n } from "../middleware/locale.ts";
import { routes } from "../routes.ts";
import { PanelPage } from "../ui/panel-page.tsx";
import { hintStyle, sectionHeadingStyle } from "../ui/panel-styles.ts";


// Every sentence here describes what the code does (docs/decisions/0011). Change one when the
// behaviour it describes changes; add nothing the code does not guarantee.
export function PrivacyPage(handle: Handle<{ i18n: I18n }>) {
  return () => {
    let { i18n } = handle.props;
    let { t } = i18n;
    return (
      <PanelPage
        i18n={i18n}
        title={t("privacy.heading")}
        back={{ href: routes.home.href(), label: t("newBoard.back") }}
      >

        <h2 mix={sectionHeadingStyle}>{t("privacy.stored.heading")}</h2>
        <ul>
          <li>{t("privacy.stored.board")}</li>
          <li>{t("privacy.stored.names")}</li>
          <li>{t("privacy.stored.passcode")}</li>
          <li>{t("privacy.stored.address")}</li>
        </ul>

        <h2 mix={sectionHeadingStyle}>{t("privacy.who.heading")}</h2>
        <ul>
          <li>{t("privacy.who.link")}</li>
          <li>{t("privacy.who.members")}</li>
          <li>{t("privacy.who.anonymous")}</li>
          <li>{t("privacy.who.operator")}</li>
        </ul>

        <h2 mix={sectionHeadingStyle}>{t("privacy.account.heading")}</h2>
        <ul>
          <li>{t("privacy.account.email")}</li>
          <li>{t("privacy.account.codes")}</li>
          <li>{t("privacy.account.sender")}</li>
          <li>
            {t("privacy.account.rights")}{" "}
            <a href={routes.account.href()}>{t("account.settings.title")}</a>
          </li>
        </ul>

        <h2 mix={sectionHeadingStyle}>{t("privacy.hosting.heading")}</h2>
        <ul>
          <li>{t("privacy.hosting.host")}</li>
          <li>{t("privacy.hosting.logs")}</li>
          <li>{t("privacy.hosting.analytics")}</li>
        </ul>

        <h2 mix={sectionHeadingStyle}>{t("privacy.browser.heading")}</h2>
        <ul>
          <li>{t("privacy.browser.session")}</li>
          <li>{t("privacy.browser.passcode")}</li>
          <li>{t("privacy.browser.preferences")}</li>
          <li>{t("privacy.browser.drafts")}</li>
          <li>{t("privacy.browser.thirdParty")}</li>
        </ul>

        <h2 mix={sectionHeadingStyle}>{t("privacy.delete.heading")}</h2>
        <ul>
          <li>{t("privacy.delete.note")}</li>
          <li>{t("privacy.delete.board")}</li>
          <li>{t("privacy.delete.member")}</li>
          <li>{t("privacy.delete.automatic")}</li>
        </ul>
        <p mix={hintStyle}>{t("privacy.delete.limits")}</p>
      </PanelPage>
    );
  };
}
