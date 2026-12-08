import type { AppContext } from "../router.ts";

/**
 * Tells open pages that a guided board changed. Call it after a successful save.
 * It never delays or fails the response; polling covers a lost announcement.
 */
export function announceBoard(
  context: Pick<AppContext, "models" | "boardEvents" | "waitUntil">,
  boardId: string,
): void {
  context.waitUntil(
    (async () => {
      try {
        // The database triggers have already raised the revision for this save.
        let status = await context.models.getGuidedStatus(boardId);
        if (status) {
          await context.boardEvents.changed(boardId, status.revision);
        }
      } catch (error) {
        console.error(error);
      }
    })(),
  );
}
