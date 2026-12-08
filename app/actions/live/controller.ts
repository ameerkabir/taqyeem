import { createAction } from "remix/router";
import { routes } from "../../routes.ts";
import { loadBoard } from "../../middleware/board.ts";
import { requireBoardMember } from "../../middleware/board-member.ts";

// Only answers whether this viewer may open the board's socket.
export default createAction(routes.live, {
  middleware: [loadBoard(), requireBoardMember()] as const,
  handler() {
    return new Response(null, { status: 204 });
  },
});
