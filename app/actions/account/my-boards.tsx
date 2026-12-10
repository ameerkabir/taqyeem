// My boards: this browser's boards, plus the account's when signed in.
import type { Handle } from "remix/component";
import { createAction } from "remix/router";
import { isolate } from "../../i18n/translator.ts";
import { loadAccount } from "../../middleware/account.ts";
import type { I18n } from "../../middleware/locale.ts";
import { boardsForMembers, linkMembers, type BoardListing } from "../../models/accounts/accounts.ts";
import { routes } from "../../routes.ts";
import { sessionMemberIds } from "../../sessions.ts";
import { PanelPage } from "../../ui/panel-page.tsx";
import { hintStyle } from "../../ui/panel-styles.ts";
import { noStore } from "../../http/cache.ts";

export const myBoardsAction = createAction(routes.myBoards, {
  middleware: [loadAccount],
  async handler(context) {
    let account = context.auth;
    let memberIds = sessionMemberIds(context.session);
    if (account.ok) {
      // Boards joined since signing in are added on the next visit here.
      await linkMembers(context.db, account.identity.id, memberIds);
    }
    let boards = await boardsForMembers(context.db, memberIds);
    return context.render(
      <MyBoardsPage i18n={context.i18n} boards={boards} email={account.ok ? account.identity.email : undefined} />,
      { headers: noStore },
    );
  },
});

export function MyBoardsPage(
  handle: Handle<{ i18n: I18n; boards: BoardListing[]; email?: string }>,
) {
  return () => {
    let { i18n, boards, email } = handle.props;
    let { t } = i18n;
    return (
      <PanelPage i18n={i18n} title={t("account.boards.title")} back={{ href: routes.home.href(), label: t("newBoard.back") }}>
        {boards.length === 0 ? (
          <p mix={hintStyle}>{t("account.boards.empty")}</p>
        ) : (
          <ul class="my-boards">
            {boards.map((board) => (
              <li key={board.boardId}>
                <a href={routes.board.href({ boardId: board.boardId })} dir="auto">
                  {board.title}
                </a>{" "}
                <span>
                  ·{" "}
                  {board.role === "organiser"
                    ? t("guided.facilitator")
                    : t("guided.participant")}
                </span>
              </li>
            ))}
          </ul>
        )}
        {email ? (
          <form method="post" action={routes.signOut.href()}>
            <p mix={hintStyle}>
              {t("account.boards.signedInAs", { email: isolate(email) })}
              {" · "}
              <a href={routes.account.href()}>{t("account.settings.title")}</a>
            </p>
            <button type="submit">{t("account.signOut")}</button>
          </form>
        ) : (
          <p mix={hintStyle}>
            {t("account.boards.signInPrompt")}{" "}
            <a href={routes.signIn.index.href()}>{t("account.signIn.title")}</a>
          </p>
        )}
      </PanelPage>
    );
  };
}
