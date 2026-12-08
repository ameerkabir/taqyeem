import { DataTableDatabaseError } from "remix/data-table";
import { isCollectLock } from "../../models/guided/errors.ts";
import { createController } from "remix/router";
import { redirect } from "remix/response/redirect";
import { routes } from "../../routes.ts";
import { announceBoard } from "../announce-board.ts";
import { loadBoard } from "../../middleware/board.ts";
import { requireBoardMember } from "../../middleware/board-member.ts";
import { cardAccessError, cardManagementError } from "../card-access.tsx";
import { EditCardPage } from "./page.tsx";
import { parseEditCardForm, readEditValues } from "./schema.ts";
import { canChangeCardCategory } from "../../models/guided/policy.ts";

export default createController(routes.editCard, {
  middleware: [
    loadBoard({ onError: cardAccessError }),
    requireBoardMember({ onError: cardAccessError, redirectToJoin: true }),
  ],
  actions: {
    async index(context) {
      let { board, member } = context;
      let card = await context.models.getCard(board.id, context.params.cardId);
      let failure = cardManagementError(
        board,
        member.id,
        card,
        "edit",
        context.i18n.t,
      );
      if (failure) {
        return cardAccessError(context, failure.message, failure.status);
      }
      if (!card) {
        return cardAccessError(
          context,
          context.i18n.t("access.cardNotFound"),
          404,
        );
      }
      let categories = await context.models.listCategories(board.id);
      return context.render(
        <EditCardPage
          i18n={context.i18n}
          board={board}
          card={card}
          categories={categories}
          canMoveCategory={
            canChangeCardCategory(board, member.id)
          }
        />,
      );
    },
    async action(context) {
      let { board, member } = context;
      let card = await context.models.getCard(board.id, context.params.cardId);
      let failure = cardManagementError(
        board,
        member.id,
        card,
        "edit",
        context.i18n.t,
      );
      if (!card || card.memberId !== member.id) {
        return cardAccessError(context, failure!.message, failure!.status);
      }
      const formError = async (
        message: string,
        status: number,
        data?: FormData,
      ) => {
        if (
          context.request.headers.get("Accept")?.includes("application/json")
        ) {
          return Response.json({ error: message }, { status });
        }
        data ??= await context.request.formData();
        let categories = await context.models.listCategories(board.id);
        return context.render(
          <EditCardPage
            i18n={context.i18n}
            board={board}
            card={card}
            categories={categories}
            canMoveCategory={
              canChangeCardCategory(board, member.id)
            }
            values={readEditValues(data)}
            error={message}
          />,
          { status },
        );
      };
      if (failure) {
        return formError(failure.message, failure.status);
      }
      let data = await context.request.formData();
      let parsed = parseEditCardForm(data, context.i18n.t);
      if (!parsed.success) {
        return formError(parsed.issues[0].message, 400, data);
      }
      let { text, categoryId, isAnonymous } = parsed.value;
      let categories = await context.models.listCategories(board.id);
      if (!categories.some((category) => category.id === categoryId)) {
        return formError(
          context.i18n.t("card.error.invalidCategory"),
          400,
          data,
        );
      }
      let updated;
      const preserveCategory =
        !canChangeCardCategory(board, member.id);
      if (preserveCategory && categoryId !== card.categoryId) {
        return formError(context.i18n.t("collect.moveRestricted"), 403, data);
      }
      try {
        updated = await context.models.updateCard(
          board.id,
          card.id,
          {
            body: text,
            categoryId,
            isAnonymous,
          },
          preserveCategory,
        );
      } catch (error) {
        if (isCollectLock(error)) {
          return formError(context.i18n.t("guided.collectOnly"), 409, data);
        }
        if (error instanceof DataTableDatabaseError) {
          return formError(context.i18n.t("editCard.failed"), 503, data);
        }
        throw error;
      }
      if (!updated) {
        return cardAccessError(
          context,
          context.i18n.t("access.cardNotFound"),
          404,
        );
      }
      announceBoard(context, board.id);
      return redirect(
        `${routes.board.href({ boardId: board.id })}?section=${encodeURIComponent(updated.categoryId)}`,
        303,
      );
    },
  },
});
