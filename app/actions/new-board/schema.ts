import * as s from "remix/data-schema";
import * as checks from "remix/data-schema/checks";
import {
  MAX_BOARD_TITLE_LENGTH,
  MAX_MEMBER_NAME_LENGTH,
  MAX_PASSCODE_LENGTH,
  MIN_PASSCODE_LENGTH,
} from "../../data/limits.ts";
import { normalizePasscode, passcodeLengthError } from "../../models/passcodes/hash.ts";
import type { Translator } from "../../i18n/translator.ts";
import { memberNameKey } from "../../models/members/name-key.ts";
import { readAvatarField } from "../../data/avatars.ts";

const newBoardForm = s.object({
  title: s
    .string()
    .transform((value) => value.trim())
    .pipe(checks.minLength(1), checks.maxLength(MAX_BOARD_TITLE_LENGTH)),
  organiserDisplayName: s
    .string()
    // A name made only of invisible characters is as good as empty.
    .refine((value) => memberNameKey(value) !== "")
    .transform((value) => value.trim())
    .pipe(checks.minLength(1), checks.maxLength(MAX_MEMBER_NAME_LENGTH)),
  // Optional: left empty, the board is open to anyone with its link.
  passcode: s
    .string()
    .transform(normalizePasscode)
    .refine((value) => value === "" || passcodeLengthError(value) === null),
});

export function readNewBoardValues(data: FormData) {
  let title = data.get("title");
  let organiserDisplayName = data.get("organiserDisplayName");
  return {
    title: typeof title === "string" ? title : "",
    organiserDisplayName:
      typeof organiserDisplayName === "string" ? organiserDisplayName : "",
    organiserAvatar: readAvatarField(data),
  };
}

export function parseNewBoardForm(data: FormData, t: Translator["t"]) {
  let titles = data.getAll("title");
  let names = data.getAll("organiserDisplayName");
  let passcodes = data.getAll("passcode");

  return s.parseSafe(
    newBoardForm,
    {
      title: titles.length === 1 ? titles[0] : undefined,
      organiserDisplayName: names.length === 1 ? names[0] : undefined,
      passcode: passcodes.length === 0 ? "" : passcodes.length === 1 ? passcodes[0] : undefined,
    },
    {
      abortEarly: true,
      errorMap(context) {
        if (context.path?.[0] === "title") {
          return context.code === "string.max_length"
            ? t("newBoard.error.titleMax", { max: MAX_BOARD_TITLE_LENGTH })
            : t("newBoard.error.titleInvalid");
        }
        if (context.path?.[0] === "organiserDisplayName") {
          return context.code === "string.max_length"
            ? t("newBoard.error.nameMax", { max: MAX_MEMBER_NAME_LENGTH })
            : t("newBoard.error.nameRequired");
        }
        if (context.path?.[0] === "passcode") {
          return t("passcode.error.length", {
            min: MIN_PASSCODE_LENGTH,
            max: MAX_PASSCODE_LENGTH,
          });
        }
      },
    },
  );
}
