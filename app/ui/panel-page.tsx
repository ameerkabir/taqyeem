// A single centred panel with a back link and a heading: the frame of the small form pages.
import type { Handle } from "remix/component";
import type { I18n } from "../middleware/locale.ts";
import { Document } from "../actions/document.tsx";
import { pageStyle, panelStyle, titleStyle } from "./panel-styles.ts";

export interface PanelPageProps {
  i18n: I18n;
  /** The page's heading. */
  title: string;
  /** The browser tab's title, when it differs from the heading. */
  documentTitle?: string;
  back: { href: string; label: string };
  children?: any;
}

export function PanelPage(handle: Handle<PanelPageProps>) {
  return () => {
    let { i18n, title, documentTitle, back, children } = handle.props;
    let { t } = i18n;
    return (
      <Document i18n={i18n} title={t("page.title", { title: documentTitle ?? title, suffix: t("app.name") })}>
        <main mix={pageStyle}>
          <section mix={panelStyle} aria-labelledby="panel-title">
            <a href={back.href}>{back.label}</a>
            <h1 id="panel-title" mix={titleStyle}>
              {title}
            </h1>
            {children}
          </section>
        </main>
      </Document>
    );
  };
}
