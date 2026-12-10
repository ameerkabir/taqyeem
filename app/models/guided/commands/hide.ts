import type { SessionView, SharedSession } from "../types.ts";
import { canModerateNotes } from "../stages.ts";
import { topics, type Theme } from "../topics.ts";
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
    requireThat(canModerateNotes(state.stage), "forbidden", 403);
    requireThat(typeof command.value === "boolean", "invalid", 400);
    requireThat(typeof command.card === "string", "invalid", 400);
    if (command.value) hide(view, state, command.card);
    else show(view, state, command.card);
  },
};

function show(view: SessionView, state: SharedSession, id: string) {
  requireThat(
    (view.hiddenCards ?? []).some((card) => card.id === id),
    "invalid",
    400,
  );
  state.hidden = (state.hidden ?? []).filter((hidden) => hidden !== id);
}

function hide(view: SessionView, state: SharedSession, id: string) {
  requireThat(
    view.cards.some((card) => card.id === id),
    "invalid",
    400,
  );
  let after = withoutNote(view.cards, state, id);
  requireThat(nothingRecorded(state, after.vanished), "recorded", 409);
  state.themes = after.themes;
  state.votes = after.votes;
  state.liveTopic = after.liveTopic;
  state.hidden = [...new Set([...(state.hidden ?? []), id])];
}

type NoteState = Pick<SharedSession, "themes" | "votes" | "liveTopic">;

/**
 * The themes, votes and live topic once note `id` is gone, and the topics that went with it.
 * Pure: `state` is left as it was.
 */
export function withoutNote(
  cards: readonly { id: string; body: string }[],
  state: NoteState,
  id: string,
) {
  let themes: Theme[] = state.themes
    .map((theme) => ({
      ...theme,
      notes: theme.notes.filter((note) => note !== id),
    }))
    .filter((theme) => theme.notes.length > 0);
  let remaining = topics({
    cards: cards.filter((card) => card.id !== id),
    state: { themes },
  });
  let left = new Set(remaining.map((topic) => topic.id));
  let vanished = topics({ cards, state })
    .map((topic) => topic.id)
    .filter((topic) => !left.has(topic));
  let votes = Object.fromEntries(
    Object.entries(state.votes).map(([member, chosen]) => [
      member,
      chosen.filter((topic) => !vanished.includes(topic)),
    ]),
  );
  let liveTopic = vanished.includes(state.liveTopic)
    ? (remaining[0]?.id ?? "")
    : state.liveTopic;
  return { themes, votes, liveTopic, vanished };
}

/** Whether none of `vanished` has an outcome, a decision or a proposed action. */
export function nothingRecorded(
  state: Pick<SharedSession, "outcomes" | "decisions" | "proposals">,
  vanished: readonly string[],
) {
  return vanished.every(
    (topic) =>
      !state.outcomes[topic] &&
      !state.decisions[topic] &&
      !state.proposals.some((proposal) => proposal.topic === topic),
  );
}
