import { unsafeHTML } from "remix/component";
import { Document, SITE_URL, localizedUrl } from "./document.tsx";
import { routes } from "../routes.ts";
import type { Handle } from "remix/component";
import type { I18n } from "../middleware/locale.ts";
/**
 * Structured data so search engines can show the app as a free web application. Built only
 * from our own catalogue text; "<" is escaped so no string can close the script element.
 */
function structuredData(i18n: I18n): string {
  let data = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: i18n.t("app.name"),
    alternateName: ["Qul Rayak", "قول رايك"],
    url: localizedUrl("/", i18n.locale),
    description: i18n.t("home.metaDescription"),
    applicationCategory: "BusinessApplication",
    operatingSystem: "Any (web browser)",
    inLanguage: ["ar", "en"],
    image: `${SITE_URL}/og-image.png`,
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  };
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export function HomePage(handle: Handle<{ i18n: I18n; deleted?: boolean }>) {
  return () => {
    let { i18n } = handle.props,
      { t } = i18n;
    return (
      <Document
        i18n={i18n}
        indexable
        title={t("home.metaTitle")}
        preview={{
          title: t("home.metaTitle"),
          description: t("home.metaDescription"),
        }}
        head={
          <script
            type="application/ld+json"
            data-rmx-key="structured-data"
            innerHTML={unsafeHTML(structuredData(i18n))}
          />
        }
      >
        <main class="home">
          <section class="home-copy">
            {handle.props.deleted && <p role="status">{t("delete.done")}</p>}
            <h1>{t("guided.homeTitle")}</h1>
            <p>{t("guided.homeIntro")}</p>
            <a class="primary" href={routes.newBoard.index.href()}>
              {t("home.create")}
            </a>
            <p>
              <a href={routes.myBoards.href()}>{t("account.boards.title")}</a>
              {" · "}
              <a href={routes.privacy.href()}>{t("privacy.link")}</a>
            </p>
          </section>
          <section class="home-preview" aria-labelledby="example-title">
            <h2 id="example-title">{t("guided.example")}</h2>
            <div class="note-grid">
              {([0, 1, 2, 3] as const).map((i) => (
                <article key={i} class="feedback-card" data-tone={i}>
                  <p dir="auto" class="note-body">
                    {t(`guided.exampleNote${i}`)}
                  </p>
                  <footer>{t(`guided.exampleCategory${i}`)}</footer>
                </article>
              ))}
            </div>
            <article class="action-card">
              <p dir="auto">{t("guided.exampleAction")}</p>
              <span class="metadata">{t("guided.agreed")}</span>
            </article>
          </section>
        </main>
      </Document>
    );
  };
}
