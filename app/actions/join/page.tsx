import type { Handle } from "remix/component";
import { MAX_MEMBER_NAME_LENGTH } from "../../data/limits.ts";
import type { I18n } from "../../middleware/locale.ts";
import { isolate } from "../../i18n/translator.ts";
import { routes } from "../../routes.ts";
import { Document } from "../document.tsx";
import { AvatarPicker } from "../../ui/avatar-picker.tsx";
import { randomDefaultAvatar } from "../../data/avatars.ts";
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
} from "../../ui/panel-styles.ts";

interface JoinPageProps {
  i18n: I18n;
  boardId: string;
  boardTitle: string;
  facilitatorName?: string;
  joinedCount?: number;
  stage?: string;
  values?: { displayName: string; avatar?: string | null };
  nameError?: string;
  /** Something went wrong saving; nothing was kept, so trying again is safe. */
  submitError?: string;
  /**
   * The board is closed. Joining still works; this only explains that the board can be viewed
   * but not contributed to, so nobody joins expecting to add notes.
   */
  closed?: boolean;
  /** A category of this board to return to after joining (already validated by the caller). */
  section?: string;
  /**
   * Name the board in a shared link's preview. Only for a board without a passcode: a
   * protected board's title is never shown to someone who has not entered it.
   */
  nameInPreview?: boolean;
}

export function JoinPage(handle: Handle<JoinPageProps>) {
  return () => {
    let {
      i18n,
      boardId,
      boardTitle,
      values,
      nameError,
      submitError,
      closed,
      section,
    } = handle.props;
    let { t } = i18n;
    let heading = t("join.heading", { title: isolate(boardTitle) });

    return (
      <Document
        i18n={i18n}
        title={t("page.title", {
          title: t("join.documentTitle"),
          suffix: t("app.name"),
        })}
        preview={{
          title: handle.props.nameInPreview
            ? t("preview.joinTitle", { title: isolate(boardTitle) })
            : t("app.name"),
          description: t("preview.joinDescription"),
        }}
      >
        <main mix={pageStyle}>
          <section mix={panelStyle} aria-labelledby="join-title">
            <a href={routes.home.href()}>{t("newBoard.back")}</a>
            {handle.props.facilitatorName && (
              <p>
                {t("guided.joinFacilitator", {
                  name: isolate(handle.props.facilitatorName),
                })}
              </p>
            )}
            <h1 id="join-title" dir="auto" mix={titleStyle}>
              {boardTitle}
            </h1>
            <p>{heading}</p>
            {handle.props.joinedCount !== undefined && (
              <p>
                {t("guided.joined", { count: handle.props.joinedCount })}
                {handle.props.stage && <> · {handle.props.stage}</>}
              </p>
            )}

            <p mix={hintStyle}>
              {closed ? t("join.introClosed") : t("join.intro")}
            </p>
            {closed && (
              // An explanation, not an error: nothing has gone wrong and joining works.
              <p id="join-closed-notice" role="note" mix={hintStyle}>
                {t("join.closedNotice")}
              </p>
            )}

            <p>{t("guided.privacy")}</p>
            <form
              method="post"
              action={routes.joinBoard.action.href({ boardId })}
              mix={formStyle}
            >
              {submitError && (
                <p id="join-submit-error" role="alert" mix={errorStyle}>
                  {submitError}
                </p>
              )}

              <label mix={fieldStyle}>
                <span>{t("join.nameLabel")}</span>
                <input
                  type="text"
                  name="displayName"
                  defaultValue={values?.displayName ?? ""}
                  maxLength={MAX_MEMBER_NAME_LENGTH}
                  required
                  autoComplete="name"
                  dir="auto"
                  aria-invalid={nameError ? "true" : undefined}
                  aria-describedby={
                    nameError
                      ? "join-name-hint join-name-error"
                      : "join-name-hint"
                  }
                  mix={inputStyle}
                />
              </label>
              <p id="join-name-hint" mix={hintStyle}>
                {t("join.nameHint")}
              </p>
              {nameError && (
                <p id="join-name-error" role="alert" mix={errorStyle}>
                  {nameError}
                </p>
              )}

              <AvatarPicker
                i18n={i18n}
                idPrefix="join"
                selected={values?.avatar ?? randomDefaultAvatar()}
              />

              {/* A native hidden field, so the category survives a submit without JavaScript. */}
              {section && (
                <input type="hidden" name="section" value={section} />
              )}

              <button type="submit" mix={submitStyle}>
                {closed ? t("join.submitClosed") : t("join.submit")}
              </button>
            </form>
            <p mix={hintStyle}>
              <a href={routes.privacy.href()}>{t("privacy.link")}</a>
            </p>
          </section>
        </main>
      </Document>
    );
  };
}
