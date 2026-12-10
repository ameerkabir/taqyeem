import type { Handle } from "remix/component";
import { MAX_PASSCODE_LENGTH, MIN_PASSCODE_LENGTH } from "../../data/limits.ts";
import type { I18n } from "../../middleware/locale.ts";
import { routes } from "../../routes.ts";
import { PanelPage } from "../../ui/panel-page.tsx";
import {
  errorStyle,
  fieldStyle,
  formStyle,
  hintStyle,
  inputStyle,
  submitStyle,
} from "../../ui/panel-styles.ts";

export function PasscodeSettingsPage(
  handle: Handle<{
    i18n: I18n;
    boardId: string;
    protected: boolean;
    saved?: "set" | "removed";
    error?: string;
  }>,
) {
  return () => {
    let { i18n, boardId, saved, error } = handle.props;
    let { t } = i18n;
    let action = routes.passcodeSettings.action.href({ boardId });
    return (
      <PanelPage
        i18n={i18n}
        title={t("passcode.settings.heading")}
        back={{ href: routes.board.href({ boardId }), label: t("passcode.settings.back") }}
      >
        {saved && (
          <p role="status">
            {t(saved === "set" ? "passcode.settings.saved" : "passcode.settings.removed")}
          </p>
        )}
        <p>{t(handle.props.protected ? "passcode.settings.on" : "passcode.settings.off")}</p>
        <p id="settings-hint" mix={hintStyle}>
          {t("passcode.settings.hint")}
        </p>
        <form method="post" action={action} mix={formStyle}>
          <input type="hidden" name="intent" value="set" />
          <label mix={fieldStyle}>
            <span>{t("passcode.settings.newLabel")}</span>
            <input
              type="text"
              name="passcode"
              required
              minLength={MIN_PASSCODE_LENGTH}
              maxLength={MAX_PASSCODE_LENGTH}
              autoComplete="off"
              autoCapitalize="off"
              dir="auto"
              aria-invalid={error ? "true" : undefined}
              aria-describedby={error ? "settings-hint settings-error" : "settings-hint"}
              mix={inputStyle}
            />
          </label>
          {error && (
            <p id="settings-error" role="alert" mix={errorStyle}>
              {error}
            </p>
          )}
          <button type="submit" mix={submitStyle}>
            {t(handle.props.protected ? "passcode.settings.change" : "passcode.settings.set")}
          </button>
        </form>
        {handle.props.protected && (
          <form method="post" action={action} mix={formStyle}>
            <input type="hidden" name="intent" value="remove" />
            <p mix={hintStyle}>{t("passcode.settings.removeHint")}</p>
            <button type="submit">{t("passcode.settings.remove")}</button>
          </form>
        )}
      </PanelPage>
    );
  };
}
