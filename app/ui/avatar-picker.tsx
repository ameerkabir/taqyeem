import { css, type Handle } from "remix/component";
import { avatarGroups, avatars } from "../data/avatars.ts";
import type { I18n } from "../middleware/locale.ts";
import { Avatar } from "./avatar.tsx";
import { visuallyHiddenStyle } from "./visually-hidden.ts";

const fieldsetStyle = css({
  display: "grid",
  gap: "var(--space-3)",
  minInlineSize: 0,
  margin: 0,
  padding: 0,
  border: 0,
  "& legend": {
    padding: 0,
    marginBlockEnd: "var(--space-2)",
    fontWeight: 600,
  },
});

const groupStyle = css({
  display: "grid",
  gap: "var(--space-2)",
  margin: 0,
});

const groupLabelStyle = css({
  margin: 0,
  color: "var(--color-text-muted)",
  fontSize: "0.875rem",
});

const optionsStyle = css({
  display: "flex",
  flexWrap: "wrap",
  gap: "var(--space-2)",
});

const optionStyle = css({
  position: "relative",
  display: "inline-grid",
  placeItems: "center",
  minInlineSize: "var(--target-min, 2.75rem)",
  minBlockSize: "var(--target-min, 2.75rem)",
  borderRadius: "50%",
  cursor: "pointer",
  outline: "2px solid transparent",
  outlineOffset: "1px",
  "&:has(input:checked)": {
    outlineColor: "var(--color-primary)",
    outlineWidth: "3px",
  },
  "&:has(input:focus-visible)": {
    outlineColor: "var(--color-text)",
    outlineStyle: "dashed",
  },
  "& input": {
    position: "absolute",
    inset: 0,
    margin: 0,
    opacity: 0,
    cursor: "pointer",
  },
});

interface AvatarPickerProps {
  i18n: I18n;
  /** The key to show as chosen (the submitted one, or a random default). */
  selected: string;
  /** Used for ids, so two pickers on one page never clash. */
  idPrefix: string;
}

/**
 * One radio per avatar, grouped. Native radios, so it works without JavaScript and with the
 * keyboard (arrow keys move between them). Non-living things come first and supply the
 * default, for members who would rather not pick an animal.
 */
export function AvatarPicker(handle: Handle<AvatarPickerProps>) {
  return () => {
    let { i18n, selected, idPrefix } = handle.props;
    let { t } = i18n;
    return (
      <fieldset mix={fieldsetStyle} aria-describedby={`${idPrefix}-avatar-hint`}>
        <legend>{t("avatar.legend")}</legend>
        {avatarGroups.map((group) => (
          <div key={group} mix={groupStyle}>
            <p id={`${idPrefix}-avatar-${group}`} mix={groupLabelStyle}>
              {t(`avatar.group.${group}`)}
            </p>
            <div
              role="group"
              aria-labelledby={`${idPrefix}-avatar-${group}`}
              mix={optionsStyle}
            >
              {avatars
                .filter((avatar) => avatar.group === group)
                .map((avatar) => {
                  let label = t(`avatar.${avatar.key}`);
                  return (
                    <label key={avatar.key} title={label} mix={optionStyle}>
                      <input
                        type="radio"
                        name="avatar"
                        value={avatar.key}
                        defaultChecked={avatar.key === selected}
                      />
                      <Avatar avatar={avatar.key} displayName="" size="large" />
                      <span mix={visuallyHiddenStyle}>{label}</span>
                    </label>
                  );
                })}
            </div>
          </div>
        ))}
        <p id={`${idPrefix}-avatar-hint`} mix={groupLabelStyle}>
          {t("avatar.hint")}
        </p>
      </fieldset>
    );
  };
}
