import { createAction } from "remix/router";
import { routes } from "../../routes.ts";
import { loadBoard } from "../../middleware/board.ts";
import { requireBoardMember } from "../../middleware/board-member.ts";
import { LIVE_BOARD_HEADER, LIVE_VERSION_HEADER } from "../../data/access.ts";

// Only answers whether this viewer may open the board's socket, and which room and passcode
// version that permission is for.
export default createAction(routes.live, {
  middleware: [loadBoard(), requireBoardMember()] as const,
  async handler(context) {
    let passcode = await context.models.getPasscode(context.board.id);
    return new Response(null, {
      status: 204,
      headers: {
        [LIVE_BOARD_HEADER]: context.board.id,
        [LIVE_VERSION_HEADER]: String(passcode?.version ?? 0),
      },
    });
  },
});
