import type { Handle, RemixNode } from "remix/component";
import type { I18n } from "../middleware/locale.ts";
import { LocaleSwitcher } from "./locale-switcher.tsx";
import { BRAND_NAME, Logo } from "../ui/logo.tsx";
import { routes } from "../routes.ts";
import { LOCALES, type Locale } from "../i18n/locales.ts";
import { LANG_PARAM } from "../middleware/locale.ts";

export interface DocumentProps {
  children?: RemixNode;
  head?: RemixNode;
  title?: string;
  i18n: I18n;
  /** Only pages with nothing board-specific may be indexed. */
  indexable?: boolean;
  /**
   * What a shared link shows (WhatsApp, Slack…). Generic unless a page passes its own; never
   * note content, member names, or anything from a board behind a passcode.
   */
  preview?: { title: string; description: string };
}

// Link previews, canonical and hreflang links need absolute addresses.
export const SITE_URL = "https://qulrayak.com";
const SOCIAL_IMAGE_URL = `${SITE_URL}/og-image.png`;

const OG_LOCALES: Record<Locale, string> = { ar: "ar_AR", en: "en_US" };

/** English is the default at the bare path; Arabic has its own address via `?lang=ar`. */
export function localizedUrl(pathname: string, locale: Locale): string {
  return locale === "en"
    ? `${SITE_URL}${pathname}`
    : `${SITE_URL}${pathname}?${LANG_PARAM}=${locale}`;
}

// Vite serves the client entry itself in dev; the built, hashed chunk in production.
const CLIENT_ENTRY_SRC = import.meta.env?.DEV
  ? "/client.ts"
  : "/assets/client.js";

/**
 * Fonts every page draws with, fetched before the stylesheets ask for them so the text
 * does not flash in a fallback font on load, back or refresh. Both scripts, since every page
 * has some of each (the language switcher, the logo). Files are in
 * public/fonts/final/fonts.css (Alexandria headings, Readex Pro body) and app.css (Rubik logo).
 */
export const PRELOADED_FONTS: readonly string[] = [
  "/fonts/final/font-3.woff2", // Alexandria, Latin
  "/fonts/final/font-0.woff2", // Alexandria, Arabic
  "/fonts/final/font-7.woff2", // Readex Pro, Latin
  "/fonts/final/font-4.woff2", // Readex Pro, Arabic
  "/fonts/rubik-latin-600.woff2",
];

export function Document(handle: Handle<DocumentProps>) {
  return () => {
    let { children, head, i18n, indexable } = handle.props;
    // Query strings such as ?deleted are not part of a page's address.
    let pathname = new URL(i18n.returnTo, SITE_URL).pathname;
    let title = handle.props.title ?? i18n.t("app.name");
    let preview = handle.props.preview ?? {
      title: i18n.t("app.name"),
      description: i18n.t("preview.description"),
    };

    // Client navigation diffs the new page into this one. preferences.js sets the theme
    // (from the system setting when there is no cookie) and data-js after load, and the
    // server cannot know them, so keep them rather than strip them on every link.
    return (
      <html
        lang={i18n.locale}
        dir={i18n.dir}
        data-theme={i18n.appearance}
        data-rmx-preserve-attrs="data-theme data-js"
      >
        <head>
          <meta charSet="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          {/* Head nodes are keyed so client navigation matches them by key, not position.
              Unkeyed, the robots meta (on some pages only) shifted every link below it, so
              each stylesheet was swapped for its neighbour's href and refetched: the page
              lost its styles until they loaded again. */}
          {!handle.props.indexable && (
            <meta
              name="robots"
              content="noindex, nofollow"
              data-rmx-key="robots"
            />
          )}
          {PRELOADED_FONTS.map((href) => (
            <link
              rel="preload"
              href={href}
              as="font"
              type="font/woff2"
              crossOrigin="anonymous"
              data-rmx-key={`preload:${href}`}
            />
          ))}
          <link rel="stylesheet" href="/app.css" data-rmx-key="css:app" />
          {/* Linked here, not @imported from final.css, so it loads alongside it. */}
          <link
            rel="stylesheet"
            href="/fonts/final/fonts.css"
            data-rmx-key="css:fonts"
          />
          <link rel="stylesheet" href="/final.css" data-rmx-key="css:final" />
          <script src="/preferences.js" data-rmx-key="preferences"></script>
          <link
            rel="icon"
            href="/favicon.svg"
            type="image/svg+xml"
            data-rmx-key="icon:svg"
          />
          <link
            rel="icon"
            href="/favicon-32.png"
            sizes="32x32"
            type="image/png"
            data-rmx-key="icon:png"
          />
          <link
            rel="apple-touch-icon"
            href="/apple-touch-icon.png"
            data-rmx-key="icon:apple"
          />
          <link
            rel="manifest"
            href="/manifest.webmanifest"
            data-rmx-key="manifest"
          />
          <meta name="theme-color" content="#0E5A45" />
          <meta name="description" content={preview.description} />
          {indexable && (
            <link
              rel="canonical"
              href={localizedUrl(pathname, i18n.locale)}
              data-rmx-key="canonical"
            />
          )}
          {indexable &&
            [...LOCALES, "x-default" as const].map((hreflang) => (
              <link
                rel="alternate"
                hreflang={hreflang}
                href={localizedUrl(
                  pathname,
                  hreflang === "x-default" ? "en" : hreflang,
                )}
                data-rmx-key={`alternate:${hreflang}`}
              />
            ))}
          <meta property="og:type" content="website" />
          {indexable && (
            <meta
              property="og:url"
              content={localizedUrl(pathname, i18n.locale)}
              data-rmx-key="og:url"
            />
          )}
          <meta property="og:locale" content={OG_LOCALES[i18n.locale]} />
          <meta property="og:site_name" content={i18n.t("app.name")} />
          <meta property="og:title" content={preview.title} />
          <meta property="og:description" content={preview.description} />
          <meta property="og:image" content={SOCIAL_IMAGE_URL} />
          <meta property="og:image:alt" content={i18n.t("app.name")} />
          <meta name="twitter:card" content="summary_large_image" />
          <meta name="twitter:title" content={preview.title} />
          <meta name="twitter:description" content={preview.description} />
          <meta name="twitter:image" content={SOCIAL_IMAGE_URL} />
          <title>{title}</title>
          {head}
          <script
            type="module"
            src={CLIENT_ENTRY_SRC}
            data-rmx-key="client"
          ></script>
        </head>
        <body>
          <header class="app-shell">
            <a
              class="brand"
              href={routes.home.href()}
              aria-label={BRAND_NAME}
              lang="en"
              dir="ltr"
            >
              <Logo />
            </a>
            {/* Phones get a ☰ button that opens the preferences as a popover: the browser
                handles opening, Esc, tapping outside and aria-expanded. preferences.js also
                closes it after a choice and on client navigation, which keeps it open. Wider
                screens, and browsers without popovers, show the same controls inline
                (final.css, "Site menu"), so they are never in the page twice. */}
            <button
              type="button"
              class="menu-toggle"
              popovertarget="site-menu"
              aria-label={i18n.t("shell.menu")}
            >
              <svg
                viewBox="0 0 24 24"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
              >
                <path class="menu-icon-open" d="M4 7h16M4 12h16M4 17h16" />
                <path class="menu-icon-close" d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
            <div id="site-menu" class="shell-preferences" popover="auto">
              {/* Account opens sign-in first when signed out, so the header needs no session. */}
              <nav class="site-nav" aria-label={i18n.t("shell.nav")}>
                <a href={routes.myBoards.href()}>
                  {i18n.t("account.boards.title")}
                </a>
                <a href={routes.account.href()}>
                  {i18n.t("account.settings.title")}
                </a>
              </nav>
              {/* aria-pressed is set by preferences.js; keep it across client navigation. */}
              <form
                class="appearance"
                method="post"
                action="/appearance"
                data-appearance-form
                aria-labelledby="appearance-label"
              >
                <span id="appearance-label" class="menu-label">
                  {i18n.t("guided.appearance")}
                </span>
                <input type="hidden" name="returnTo" value={i18n.returnTo} />
                <button
                  type="submit"
                  name="appearance"
                  value="light"
                  data-appearance="light"
                  data-rmx-preserve-attrs="aria-pressed"
                >
                  {i18n.t("guided.light")}
                </button>
                <button
                  type="submit"
                  name="appearance"
                  value="dark"
                  data-appearance="dark"
                  data-rmx-preserve-attrs="aria-pressed"
                >
                  {i18n.t("guided.dark")}
                </button>
              </form>
              <LocaleSwitcher i18n={i18n} />
            </div>
          </header>
          {children}
        </body>
      </html>
    );
  };
}
