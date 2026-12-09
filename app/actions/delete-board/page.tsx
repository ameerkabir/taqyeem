import type { Handle } from "remix/component";
import type { I18n } from "../../middleware/locale.ts";
import { isolate } from "../../i18n/translator.ts";
import { routes } from "../../routes.ts";
import { Document } from "../document.tsx";
import {
  errorStyle,
  formStyle,
  hintStyle,
  pageStyle,
  panelStyle,
  submitStyle,
  titleStyle,
} from "../new-board/styles.ts";

export function DeleteBoardPage(
  handle: Handle<{ i18n: I18n; boardId: string; boardTitle: string; error?: string }>,
) {
  return () => {
    let { i18n, boardId, boardTitle, error } = handle.props;
    let { t } = i18n;
    return (
      <Document
        i18n={i18n}
        title={t("page.title", { title: t("delete.heading"), suffix: t("app.name") })}
      >
        <main mix={pageStyle}>
          <section mix={panelStyle} aria-labelledby="delete-title">
            <a href={routes.board.href({ boardId })}>{t("delete.cancel")}</a>
            <h1 id="delete-title" mix={titleStyle}>
              {t("delete.heading")}
            </h1>
            <p>{t("delete.which", { title: isolate(boardTitle) })}</p>
            <p id="delete-warning" mix={hintStyle}>
              {t("delete.warning")}
            </p>
            <form
              method="post"
              action={routes.deleteBoard.action.href({ boardId })}
              mix={formStyle}
            >
              <label>
                <input
                  type="checkbox"
                  name="confirm"
                  value="yes"
                  required
                  aria-describedby={error ? "delete-warning delete-error" : "delete-warning"}
                />{" "}
                {t("delete.confirm")}
              </label>
              {error && (
                <p id="delete-error" role="alert" mix={errorStyle}>
                  {error}
                </p>
              )}
              <button type="submit" mix={submitStyle}>
                {t("delete.submit")}
              </button>
            </form>
          </section>
        </main>
      </Document>
    );
  };
}
