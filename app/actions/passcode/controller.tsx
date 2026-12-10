import { createController } from "remix/router";
import { redirect } from "remix/response/redirect";
import { routes } from "../../routes.ts";
import { loadBoard } from "../../middleware/board.ts";
import { clientAddress } from "../../middleware/client-address.ts";
import { MAX_PASSCODE_LENGTH } from "../../data/limits.ts";
import { normalizePasscode } from "../../models/passcodes/hash.ts";
import { attemptLimits } from "../../models/passcodes/attempts.ts";
import { boardNotFound } from "../board-not-found.tsx";
import { PasscodePage } from "./page.tsx";
import { noStore } from "../../http/cache.ts";

// Where entry leads: the join form, which sends existing members straight to the board.
function onward(boardId: string, section: unknown) {
  let href = routes.joinBoard.index.href({ boardId });
  return typeof section === "string" && section && section.length <= 100
    ? `${href}?${new URLSearchParams({ section })}`
    : href;
}

export default createController(routes.passcode, {
  middleware: [loadBoard({ onError: boardNotFound, withoutPasscode: true })],
  actions: {
    async index(context) {
      let { board } = context;
      let section = context.url.searchParams.get("section") ?? undefined;
      let current = await context.models.getPasscode(board.id);
      if (
        !current?.hash ||
        (await context.boardAccess.permits(context.request, board.id, current.version))
      ) {
        return redirect(onward(board.id, section), 303);
      }
      return context.render(
        <PasscodePage i18n={context.i18n} boardId={board.id} section={section} />,
        { headers: noStore },
      );
    },

    async action(context) {
      let { board } = context;
      let data = await context.request.formData();
      let section = data.get("section");
      let current = await context.models.getPasscode(board.id);
      if (!current?.hash) {
        return redirect(onward(board.id, section), 303);
      }

      let passcode = normalizePasscode(data.get("passcode"));
      // Empty or over-long input cannot be right, so it is neither hashed nor counted.
      let result =
        !passcode || [...passcode].length > MAX_PASSCODE_LENGTH
          ? "wrong"
          : await context.passcodes.verify(
              board.id,
              clientAddress(context.request),
              passcode,
              current.hash,
            );
      if (result !== "ok") {
        let limited = result === "limited";
        return context.render(
          <PasscodePage
            i18n={context.i18n}
            boardId={board.id}
            section={typeof section === "string" ? section : undefined}
            error={context.i18n.t(limited ? "passcode.error.limited" : "passcode.error.wrong")}
          />,
          {
            status: limited ? 429 : 403,
            headers: {
              ...noStore,
              ...(limited
                ? { "Retry-After": String(attemptLimits.addressWindowMs / 1000) }
                : {}),
            },
          },
        );
      }

      let response = redirect(onward(board.id, section), 303);
      // The version read with the hash: if the passcode changed meanwhile, this grants nothing.
      response.headers.append(
        "Set-Cookie",
        await context.boardAccess.grant(context.request, board.id, current.version),
      );
      return response;
    },
  },
});
