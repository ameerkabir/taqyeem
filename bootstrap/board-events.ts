import type { BoardEvents } from "../app/middleware/dependencies.ts";
import type { BoardRoom } from "./board-room.ts";

export function createBoardEvents(
  rooms: DurableObjectNamespace<BoardRoom>,
): BoardEvents {
  return {
    async changed(boardId, revision) {
      await rooms.getByName(boardId).boardChanged(boardId, revision);
    },
    async accessChanged(boardId, version) {
      await rooms.getByName(boardId).accessChanged(version);
    },
    async deleted(boardId) {
      await rooms.getByName(boardId).boardDeleted();
    },
  };
}
