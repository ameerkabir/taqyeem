import { moderatedStages } from "../stages.ts";
import { topics } from "../topics.ts";
import { requireThat } from "../validation.ts";
import type { CommandHandler } from "./types.ts";

/**
 * The facilitator hides a note from the team, or shows it again (#21). `value: true` hides.
 *
 * Hiding takes the note out of its theme (an emptied theme goes too) and drops votes for any
 * topic that disappears as a result. It is refused if that topic already has an outcome, a
 * decision or actions, so nothing recorded is lost. A note shown again returns as its own
 * topic, not into its old theme.
 */
export const hideNote: CommandHandler = {
  facilitatorOnly: true,
  changesEvidence: true,
  apply({ view, state, command }) {
    requireThat(moderatedStages.includes(state.stage), "forbidden", 403);
    requireThat(typeof command.value === "boolean", "invalid", 400);
    let id = command.card;
    let hidden = new Set(state.hidden ?? []);

    if (!command.value) {
      requireThat(
        typeof id === "string" && (view.hiddenCards ?? []).some((card) => card.id === id),
        "invalid",
        400,
      );
      hidden.delete(id);
      state.hidden = [...hidden];
      return;
    }

    requireThat(
      typeof id === "string" && view.cards.some((card) => card.id === id),
      "invalid",
      400,
    );
    let before = topics(view).map((topic) => topic.id);
    state.themes = state.themes
      .map((theme) => ({ ...theme, notes: theme.notes.filter((note) => note !== id) }))
      .filter((theme) => theme.notes.length > 0);
    let remaining = new Set(
      topics({ cards: view.cards.filter((card) => card.id !== id), state }).map((t) => t.id),
    );
    let vanished = before.filter((topic) => !remaining.has(topic));
    requireThat(
      vanished.every(
        (topic) =>
          !state.outcomes[topic] &&
          !state.decisions[topic] &&
          !state.proposals.some((proposal) => proposal.topic === topic),
      ),
      "recorded",
      409,
    );
    for (let [member, chosen] of Object.entries(state.votes)) {
      state.votes[member] = chosen.filter((topic) => !vanished.includes(topic));
    }
    if (vanished.includes(state.liveTopic)) {
      state.liveTopic = [...remaining][0] ?? "";
    }
    hidden.add(id);
    state.hidden = [...hidden];
  },
};
