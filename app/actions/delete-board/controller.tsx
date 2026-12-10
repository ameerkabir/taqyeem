import { createController } from "remix/router";
import { redirect } from "remix/response/redirect";
import { routes } from "../../routes.ts";
import { loadBoard } from "../../middleware/board.ts";
import { requireBoardMember } from "../../middleware/board-member.ts";
import { requireBoardOrganiser } from "../../middleware/board-organiser.ts";
import { boardNotFound } from "../board-not-found.tsx";
import { DeleteBoardPage } from "./page.tsx";
import { noStore } from "../../http/cache.ts";

// Only the facilitator, only after ticking the confirmation, with or without JavaScript.
export default createController(routes.deleteBoard, {
  middleware: [
    loadBoard({ onError: boardNotFound }),
    requireBoardMember({ redirectToJoin: true }),
    requireBoardOrganiser(),
  ],
  actions: {
    index(context) {
      return context.render(
        <DeleteBoardPage
          i18n={context.i18n}
          boardId={context.board.id}
          boardTitle={context.board.title}
        />,
        { headers: noStore },
      );
    },

    async action(context) {
      let { board, member } = context;
      let data = await context.request.formData();
      if (data.get("confirm") !== "yes") {
        return context.render(
          <DeleteBoardPage
            i18n={context.i18n}
            boardId={board.id}
            boardTitle={board.title}
            error={context.i18n.t("delete.unconfirmed")}
          />,
          { status: 400 },
        );
      }

      if (!(await context.models.deleteBoard(board.id, member.id))) {
        return boardNotFound(context, context.i18n.t("access.boardNotFound"), 404);
      }
      // The data is already gone, so a room that cannot be reached must not report failure.
      // Its sockets only carry revision numbers, and failed passcode attempts expire by alarm.
      try {
        await context.boardEvents.deleted(board.id);
      } catch (error) {
        console.error("Closing a deleted board's room failed", error);
      }
      let response = redirect(`${routes.home.href()}?deleted=1`, 303);
      response.headers.append(
        "Set-Cookie",
        await context.boardAccess.clear(context.request, board.id),
      );
      return response;
    },
  },
});
