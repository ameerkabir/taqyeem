import { DataTableDatabaseError } from "remix/data-table";
import { boards } from "../../data/tables.ts";
import { createSession } from "../../models/guided/session.ts";
import { createController } from "remix/router";
import { redirect } from "remix/response/redirect";
import { routes } from "../../routes.ts";
import { boardMemberSessionKey } from "../../sessions.ts";
import { NewBoardPage } from "./page.tsx";
import { parseNewBoardForm, readNewBoardValues } from "./schema.ts";
import { readAvatarField } from "../../data/avatars.ts";
import { defaultCategoryLabels } from "../../data/board-defaults.ts";
import { CreateBoardError } from "../../models/boards/create.ts";
import { clientAddress } from "../../middleware/client-address.ts";

export default createController(routes.newBoard, {
  actions: {
    index(context) {
      return context.render(<NewBoardPage i18n={context.i18n} />);
    },

    async action(context) {
      let data = await context.request.formData();
      let parsed = parseNewBoardForm(data, context.i18n.t);

      if (!parsed.success) {
        let issue = parsed.issues[0];
        return context.render(
          <NewBoardPage
            i18n={context.i18n}
            values={readNewBoardValues(data)}
            titleError={issue.path?.[0] === "title" ? issue.message : undefined}
            organiserNameError={
              issue.path?.[0] === "organiserDisplayName"
                ? issue.message
                : undefined
            }
          />,
          { status: 400 },
        );
      }

      // Counted after validation: a rejected form writes nothing.
      if (!(await context.rateLimits.createBoard(clientAddress(context.request)))) {
        return context.render(
          <NewBoardPage
            i18n={context.i18n}
            values={readNewBoardValues(data)}
            submitError={context.i18n.t("newBoard.error.rateLimited")}
          />,
          { status: 429, headers: { "Retry-After": "60" } },
        );
      }

      let created;
      try {
        created = await context.models.createBoard({
          ...parsed.value,
          // Cosmetic, so never a reason to refuse: anything unknown is simply no avatar.
          organiserAvatar: readAvatarField(data),
          categoryLabels: defaultCategoryLabels(context.i18n.t),
        });
        await createSession(context.db, created.board.id, {
          requireCategorySetup: true,
        });
      } catch (error) {
        if (error instanceof DataTableDatabaseError && created) {
          let orphanedBoardId;
          try {
            await context.db.delete(boards, created.board.id);
          } catch {
            orphanedBoardId = created.board.id;
          }
          error = new CreateBoardError({ cause: error, orphanedBoardId });
        }
        // Only storage failures are turned into a retry page; anything else is a bug.
        if (!(error instanceof CreateBoardError)) {
          throw error;
        }
        if (error.cleanupFailed) {
          // The failed board could not be removed; surface its id so it can be cleaned up.
          console.error("createBoard cleanup failed", {
            orphanedBoardId: error.orphanedBoardId,
          });
        }
        console.error("createBoard failed", error.cause);
        return context.render(
          <NewBoardPage
            i18n={context.i18n}
            values={readNewBoardValues(data)}
            submitError={context.i18n.t("newBoard.error.saveFailed")}
          />,
          { status: 500 },
        );
      }
      let { board, organiser } = created;

      context.session.regenerateId(true);
      context.session.set(boardMemberSessionKey(board.id), organiser.id);

      return redirect(routes.board.href({ boardId: board.id }), 303);
    },
  },
});
