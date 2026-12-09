import type { Handle } from "remix/component";
import { MAX_PASSCODE_LENGTH } from "../../data/limits.ts";
import type { I18n } from "../../middleware/locale.ts";
import { routes } from "../../routes.ts";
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

/** Shown before anything about the board, so it takes no board details at all. */
export function PasscodePage(
  handle: Handle<{ i18n: I18n; boardId: string; section?: string; error?: string }>,
) {
  return () => {
    let { i18n, boardId, section, error } = handle.props;
    let { t } = i18n;
    return (
      <Document
        i18n={i18n}
        title={t("page.title", { title: t("passcode.heading"), suffix: t("app.name") })}
      >
        <main mix={pageStyle}>
          <section mix={panelStyle} aria-labelledby="passcode-title">
            <a href={routes.home.href()}>{t("newBoard.back")}</a>
            <h1 id="passcode-title" mix={titleStyle}>
              {t("passcode.heading")}
            </h1>
            <p id="passcode-hint" mix={hintStyle}>
              {t("passcode.intro")}
            </p>
            <form method="post" action={routes.passcode.action.href({ boardId })} mix={formStyle}>
              <label mix={fieldStyle}>
                <span>{t("passcode.label")}</span>
                <input
                  type="password"
                  name="passcode"
                  required
                  maxLength={MAX_PASSCODE_LENGTH}
                  autoComplete="current-password"
                  dir="auto"
                  aria-invalid={error ? "true" : undefined}
                  aria-describedby={error ? "passcode-hint passcode-error" : "passcode-hint"}
                  mix={inputStyle}
                />
              </label>
              {error && (
                <p id="passcode-error" role="alert" mix={errorStyle}>
                  {error}
                </p>
              )}
              {section && <input type="hidden" name="section" value={section} />}
              <button type="submit" mix={submitStyle}>
                {t("passcode.submit")}
              </button>
            </form>
          </section>
        </main>
      </Document>
    );
  };
}
