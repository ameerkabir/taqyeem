import { PanelPage } from "../../ui/panel-page.tsx";
import { AvatarPicker } from "../../ui/avatar-picker.tsx";
import { randomDefaultAvatar } from "../../data/avatars.ts";
import { routes } from "../../routes.ts";
import type { Handle } from "remix/component";
import type { I18n } from "../../middleware/locale.ts";
import {
  MAX_BOARD_TITLE_LENGTH,
  MAX_MEMBER_NAME_LENGTH,
  MAX_PASSCODE_LENGTH,
  MIN_PASSCODE_LENGTH,
} from "../../data/limits.ts";
import {
  hintStyle,
  formStyle,
  fieldStyle,
  inputStyle,
  submitStyle,
  errorStyle,
} from "../../ui/panel-styles.ts";

interface NewBoardPageProps {
  i18n: I18n;
  values?: {
    title: string;
    organiserDisplayName: string;
    organiserAvatar?: string | null;
  };
  titleError?: string;
  organiserNameError?: string;
  passcodeError?: string;
  /** Something went wrong saving the board; nothing was kept, so trying again is safe. */
  submitError?: string;
}

export function NewBoardPage(handle: Handle<NewBoardPageProps>) {
  return () => {
    let { i18n, values, titleError, organiserNameError, submitError } =
      handle.props;
    let { t } = i18n;
    let { passcodeError } = handle.props;

    return (
      <PanelPage
        i18n={i18n}
        title={t("newBoard.heading")} documentTitle={t("newBoard.documentTitle")}
        back={{ href: routes.home.href(), label: t("newBoard.back") }}
      >
        <p mix={hintStyle}>{t("newBoard.intro")}</p>

        <form
          method="post"
          action={routes.newBoard.action.href()}
          mix={formStyle}
        >
          {submitError && (
            <p id="board-submit-error" role="alert" mix={errorStyle}>
              {submitError}
            </p>
          )}

          <label mix={fieldStyle}>
            <span>{t("newBoard.titleLabel")}</span>
            <input
              type="text"
              name="title"
              defaultValue={values?.title ?? ""}
              maxLength={MAX_BOARD_TITLE_LENGTH}
              aria-invalid={titleError ? "true" : undefined}
              aria-describedby={
                titleError ? "board-title-error" : undefined
              }
              placeholder={t("newBoard.titlePlaceholder")}
              required
              dir="auto"
              mix={inputStyle}
            />
          </label>

          {titleError && (
            <p id="board-title-error" role="alert" mix={errorStyle}>
              {titleError}
            </p>
          )}

          <label mix={fieldStyle}>
            <span>{t("newBoard.nameLabel")}</span>
            <input
              type="text"
              name="organiserDisplayName"
              defaultValue={values?.organiserDisplayName ?? ""}
              maxLength={MAX_MEMBER_NAME_LENGTH}
              required
              autoComplete="name"
              dir="auto"
              aria-invalid={organiserNameError ? "true" : undefined}
              aria-describedby={
                organiserNameError
                  ? "organiser-name-hint organiser-name-error"
                  : "organiser-name-hint"
              }
              mix={inputStyle}
            />
          </label>

          <p id="organiser-name-hint" mix={hintStyle}>
            {t("newBoard.nameHint")}
          </p>

          {organiserNameError && (
            <p id="organiser-name-error" role="alert" mix={errorStyle}>
              {organiserNameError}
            </p>
          )}

          {/* Never filled back in: a rejected form must not echo the secret into the page. */}
          <label mix={fieldStyle}>
            <span>{t("newBoard.passcodeLabel")}</span>
            <input
              type="text"
              name="passcode"
              minLength={MIN_PASSCODE_LENGTH}
              maxLength={MAX_PASSCODE_LENGTH}
              autoComplete="off"
              autoCapitalize="off"
              dir="auto"
              aria-invalid={passcodeError ? "true" : undefined}
              aria-describedby={
                passcodeError ? "passcode-hint passcode-error" : "passcode-hint"
              }
              mix={inputStyle}
            />
          </label>
          <p id="passcode-hint" mix={hintStyle}>
            {t("newBoard.passcodeHint", { min: MIN_PASSCODE_LENGTH })}
          </p>
          {passcodeError && (
            <p id="passcode-error" role="alert" mix={errorStyle}>
              {passcodeError}
            </p>
          )}
          <AvatarPicker
            i18n={i18n}
            idPrefix="organiser"
            selected={values?.organiserAvatar ?? randomDefaultAvatar()}
          />


          <button type="submit" mix={submitStyle}>
            {t("newBoard.submit")}
          </button>
        </form>
        <p mix={hintStyle}>
          <a href={routes.privacy.href()}>{t("privacy.link")}</a>
        </p>
      </PanelPage>
    );
  };
}
