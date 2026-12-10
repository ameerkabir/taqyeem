import { createController } from "remix/router";
import { redirect } from "remix/response/redirect";
import { routes } from "../../routes.ts";
import { loadBoard } from "../../middleware/board.ts";
import { requireBoardMember } from "../../middleware/board-member.ts";
import { requireBoardOrganiser } from "../../middleware/board-organiser.ts";
import { MIN_PASSCODE_LENGTH, MAX_PASSCODE_LENGTH } from "../../data/limits.ts";
import { normalizePasscode, passcodeLengthError } from "../../models/passcodes/hash.ts";
import { boardNotFound } from "../board-not-found.tsx";
import { PasscodeSettingsPage } from "./page.tsx";
import { noStore } from "../../http/cache.ts";

// The facilitator sets, changes or removes the passcode.
export default createController(routes.passcodeSettings, {
  middleware: [
    loadBoard({ onError: boardNotFound }),
    requireBoardMember({ redirectToJoin: true }),
    requireBoardOrganiser(),
  ],
  actions: {
    async index(context) {
      let { board } = context;
      let current = await context.models.getPasscode(board.id);
      let saved = context.url.searchParams.get("saved");
      return context.render(
        <PasscodeSettingsPage
          i18n={context.i18n}
          boardId={board.id}
          protected={!!current?.hash}
          saved={saved === "set" || saved === "removed" ? saved : undefined}
        />,
        { headers: noStore },
      );
    },

    async action(context) {
      let { board } = context;
      let data = await context.request.formData();
      let intent = data.get("intent");
      let back = routes.passcodeSettings.index.href({ boardId: board.id });

      if (intent === "remove") {
        await context.models.setPasscode(board.id, null);
        return redirect(`${back}?saved=removed`, 303);
      }

      let passcode = normalizePasscode(data.get("passcode"));
      let invalid = passcodeLengthError(passcode);
      if (intent !== "set" || invalid) {
        let current = await context.models.getPasscode(board.id);
        return context.render(
          <PasscodeSettingsPage
            i18n={context.i18n}
            boardId={board.id}
            protected={!!current?.hash}
            error={context.i18n.t("passcode.error.length", {
              min: MIN_PASSCODE_LENGTH,
              max: MAX_PASSCODE_LENGTH,
            })}
          />,
          { status: 400 },
        );
      }

      let hash = await context.passcodes.hash(board.id, passcode);
      let version = await context.models.setPasscode(board.id, hash);
      // The new version already refuses old access. Closing sockets is on top of that (they
      // only carry revision numbers), so a failure here must not undo or hide the change.
      try {
        await context.boardEvents.accessChanged(board.id, version);
      } catch (error) {
        console.error("Closing live connections failed", error);
      }
      let response = redirect(`${back}?saved=set`, 303);
      response.headers.append(
        "Set-Cookie",
        await context.boardAccess.grant(context.request, board.id, version),
      );
      return response;
    },
  },
});
