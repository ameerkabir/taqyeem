import { moderatedStages } from "../../../../models/guided/stages.ts";
import { NoteCard } from "../cards.tsx";
import type { WorkspaceView } from "./types.ts";

/**
 * Notes the facilitator hid (#21). The server sends them only to the facilitator (all of them)
 * and to each note's author (their own), so this shows whatever arrived: a collapsed list with
 * "Show again" for the facilitator, an explanation for an author.
 */
export function hiddenNotes(v: WorkspaceView) {
  let { data, t } = v;
  let hidden = data.hiddenCards ?? [];
  if (v.record || hidden.length === 0) {
    return null;
  }
  let canShow = v.canManage && moderatedStages.includes(data.state.stage);
  return (
    <details class="hidden-notes" open={!v.facilitator}>
      <summary>
        {v.facilitator
          ? t("guided.hiddenNotes", { count: hidden.length })
          : t("guided.yourHiddenNotes")}
      </summary>
      <p class="stage-description">
        {v.facilitator ? t("guided.hiddenNotesHint") : t("guided.hiddenByFacilitator")}
      </p>
      <div class="note-grid">
        {hidden.map((card) => (
          <div key={card.id} class="hidden-note" data-hidden-card={card.id}>
            <NoteCard data={data} locale={v.locale} card={card} readOnly />
            {canShow &&
              v.command("hide-note", { card: card.id, value: false }, t("guided.unhide"))}
          </div>
        ))}
      </div>
    </details>
  );
}
