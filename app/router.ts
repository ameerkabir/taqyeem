import { createRouter, type RouterContext } from "remix/router";
import { render } from "remix/middleware/render";
import { cop } from "remix/middleware/cop";
import { loadLocale, getI18n } from "./middleware/locale.ts";
import {
  loadAppDependencies,
  type AppDependencies,
} from "./middleware/dependencies.ts";
import { loadSession } from "./sessions.ts";
import { loadBoardAccess } from "./middleware/board-access.ts";
import deleteBoardController from "./actions/delete-board/controller.tsx";
import passcodeController from "./actions/passcode/controller.tsx";
import passcodeSettingsController from "./actions/passcode-settings/controller.tsx";

import {
  stateController,
  commandController,
} from "./actions/guided/controller.tsx";
import controller from "./actions/controller.tsx";
import liveController from "./actions/live/controller.ts";
import boardController from "./actions/board/controller.tsx";
import newCardController from "./actions/new-card/controller.tsx";
import editCardController from "./actions/edit-card/controller.tsx";
import deleteCardController from "./actions/delete-card/controller.tsx";
import { routes } from "./routes.ts";
import { loadBoardModels } from "./middleware/models.ts";
import boardCardsController from "./actions/board-cards/controller.tsx";
import voteController from "./actions/vote/controller.ts";
import boardVotingController from "./actions/board-voting/controller.ts";
import boardStatusController from "./actions/board-status/controller.ts";
import editActionController from "./actions/edit-action/controller.tsx";
import appearanceController from "./actions/appearance/controller.ts";
import localeController from "./actions/locale/controller.ts";
import newBoardController from "./actions/new-board/controller.tsx";
import joinController from "./actions/join/controller.tsx";
import { signInController } from "./actions/sign-in/controller.tsx";
import { signInCodeController } from "./actions/sign-in/code-controller.tsx";
import { signInLinkController } from "./actions/sign-in/link-controller.tsx";
import { myBoardsAction } from "./actions/account/my-boards.tsx";
import { signOutAction } from "./actions/account/sign-out.ts";
import {
  accountAction,
  accountDeleteAction,
  accountExportAction,
} from "./actions/account/controller.tsx";

// Static files under `public/` and compiled client scripts under `/assets/*` are served
// directly by Vite in dev and by Cloudflare's Workers Assets in production (see
// vite.config.ts and wrangler.jsonc) — this router only ever sees dynamic requests.
export interface AppRouterOptions extends AppDependencies {
  sessionSecret: string | string[];
}

// A fresh router for each incoming request; never cache request capabilities.
export function createAppRouter(options: AppRouterOptions) {
  let router = createRouter({
    middleware: [
      loadLocale(),
      cop({
        // Locale resolves before cop so a rejected cross-origin request keeps the user's language.
        onDeny: (_reason, context) =>
          new Response(getI18n(context).t("access.crossOriginDenied"), {
            status: 403,
          }),
      }),
      render(),
      loadAppDependencies(options),
      loadSession(options.sessionSecret, options.db),
      loadBoardAccess(options.sessionSecret),
      loadBoardModels(),
    ],
  });

  router.map({ home: routes.home, privacy: routes.privacy }, controller);
  router.map(routes.board, boardController);
  router.map(routes.deleteBoard, deleteBoardController);
  router.map(routes.sessionState, stateController);
  router.map(routes.editAction, editActionController);
  router.map(routes.sessionCommand, commandController);
  router.map(routes.live, liveController);
  router.map(routes.newCard, newCardController);
  router.map(routes.editCard, editCardController);
  router.map(routes.deleteCard, deleteCardController);
  router.map(routes.boardCards, boardCardsController);
  router.map(routes.vote, voteController);
  router.map(routes.boardVoting, boardVotingController);
  router.map(routes.boardStatus, boardStatusController);
  router.map(routes.newBoard, newBoardController);
  router.map(routes.joinBoard, joinController);
  router.map(routes.passcode, passcodeController);
  router.map(routes.passcodeSettings, passcodeSettingsController);
  router.map(routes.setLocale, localeController);
  router.map(routes.setAppearance, appearanceController);
  router.map(routes.myBoards, myBoardsAction);
  router.map(routes.signIn, signInController);
  router.map(routes.signInCode, signInCodeController);
  router.map(routes.signInLink, signInLinkController);
  router.map(routes.signOut, signOutAction);
  router.map(routes.account, accountAction);
  router.map(routes.accountExport, accountExportAction);
  router.map(routes.accountDelete, accountDeleteAction);

  return router;
}

export type AppContext = RouterContext<ReturnType<typeof createAppRouter>>;

declare module "remix" {
  interface RouterTypes {
    context: AppContext;
  }
}
