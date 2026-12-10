import { moderatedStages } from "../../../models/guided/stages.ts";
// Works out, for one render, everything the stage sections need.
import { routes } from "../../../routes.ts";
import type { Proposal } from "../../../models/guided/session.ts";
import { topics as sourceTopics } from "../../../models/guided/topics.ts";
import { canFilterActions, matchesActionFilter } from "../client/action-filter.ts";
import type { Clipboard } from "../client/clipboard.ts";
import type { Editors } from "../client/editors.ts";
import { laneLayout } from "../client/lanes.ts";
import type { createNoteDrag } from "../client/note-drag.ts";
import { refreshSession } from "../client/session-sync.ts";
import { buildSummaryText } from "../client/summary-text.ts";
import type { ViewEvents } from "../client/view-events.ts";
import {
  canMoveNotes,
  notesAllowed,
  translatorFor,
  viewing,
  type initialEditorTopics,
  type WorkspaceContext,
} from "../client/workspace-state.ts";
import { ActionCard, Evidence, NoteCard } from "./cards.tsx";
import { CommandForm } from "./command-form.tsx";
import { openEditor } from "./stages/editor-launch.ts";
import type { WorkspaceView } from "./stages/types.ts";

export interface ViewTools {
  editors: Editors;
  events: ViewEvents;
  clipboard: Clipboard;
  drag: ReturnType<typeof createNoteDrag>;
  rootId: string;
  initialTopics: ReturnType<typeof initialEditorTopics>;
}

/** The live data, or an archived record's snapshot, at the stage being viewed. */
function shownSession(context: WorkspaceContext) {
  let { data } = context.state;
  let archived = context.props.record;
  let { stage, readOnly } = viewing(context);
  let state = {
    ...data.state,
    stage,
    ...(archived
      ? {
          closure: archived.closure,
          closureVersion: archived.version,
          proposals: archived.closure.proposals,
        }
      : {}),
  };
  let display = {
    ...data,
    state,
    cards: archived?.closure.cards ?? data.cards,
    categories: archived?.closure.categories ?? data.categories,
  };
  return { state, display, readOnly, archived };
}

/** Topics by votes, and which ones the team and this viewer are looking at. */
function shownTopics(context: WorkspaceContext, liveTopic: string | undefined) {
  let { state, props } = context;
  let topics = props.record?.closure.topics ?? sourceTopics(state.data);
  let ranked = [...topics].sort(
    (a, b) => (state.data.counts[b.id] ?? 0) - (state.data.counts[a.id] ?? 0),
  );
  if (
    state.privateTopic &&
    !ranked.some((topic) => topic.id === state.privateTopic)
  ) {
    state.privateTopic = "";
  }
  let sharedTopic = ranked.find((topic) => topic.id === liveTopic);
  let active =
    ranked.find((topic) => topic.id === state.privateTopic) ??
    sharedTopic ??
    ranked[0];
  return { topics, ranked, sharedTopic, active };
}

export function buildWorkspaceView(
  context: WorkspaceContext,
  tools: ViewTools,
): WorkspaceView {
  let { editors, events, clipboard, drag, rootId, initialTopics } = tools;
  let ui = context.state;
  let { data } = ui;
  let { locale, initialView, origin } = context.props;
  let { t, formatNumber } = translatorFor(context);
  let { state, display, readOnly, archived } = shownSession(context);
  let { topics, ranked, sharedTopic, active } = shownTopics(
    context,
    state.liveTopic,
  );
  let facilitator = data.memberId === data.board.organiserMemberId;
  let { current, lanes, columns } = laneLayout(data.categories, ui.category);
  let canFilter = canFilterActions(state.proposals.length);
  // A stale URL or saved choice must never hide items when the filter is absent.
  if (!archived && !canFilter) {
    ui.filter = "all";
  }
  let matches = (proposal: Proposal, value: string) =>
    matchesActionFilter(proposal, value, data.memberId);
  let inviteUrl = new URL(
    routes.joinBoard.index.href({ boardId: data.board.id }),
    origin,
  ).href;

  let afterEditorOpened = (form: HTMLFormElement) => {
    editors.save(form);
    editors.persist();
  };
  let capture: WorkspaceView["capture"] = (card, topic) =>
    openEditor(
      context.root(),
      "action",
      (_form, select, text) => {
        if (card) {
          text.value = card.body;
        }
        select.value =
          (topic ?? topics.find((t) => card && t.notes.includes(card.id)))?.id ??
          "";
      },
      afterEditorOpened,
    );
  let recordDecision: WorkspaceView["recordDecision"] = (topic) =>
    openEditor(
      context.root(),
      "decision",
      (_form, select, text) => {
        select.value = topic.id;
        text.value = state.decisions[topic.id] ?? "";
      },
      afterEditorOpened,
    );

  return {
    data,
    display,
    state,
    record: archived,
    initialView,
    facilitator,
    canManage: facilitator && !readOnly,
    readOnly,
    pending: ui.pending,
    error: ui.error,
    status: ui.status,
    connection: ui.connection,
    needsJoin: ui.needsJoin,
    rootId,
    locale,
    t,
    formatNumber,
    topics,
    ranked,
    sharedTopic,
    active,
    privateTopic: ui.privateTopic,
    mine: state.votes[data.memberId] ?? [],
    initialCaptureTopic: initialTopics.capture,
    initialDecisionTopic: initialTopics.decision,
    category: ui.category,
    currentCategory: current,
    lanes,
    laneColumns: columns,
    dropCategory: drag.dropCategory(),
    canMoveNotes: canMoveNotes(context),
    notesAllowed: notesAllowed(context),
    submission: ui.submission,
    filter: ui.filter,
    filtered: state.proposals.filter((p) => matches(p, ui.filter)),
    canFilter,
    matches,
    command: (kind, fields, label) => (
      <CommandForm data={data} kind={kind} fields={fields}>
        <button
          disabled={
            ui.pending ||
            readOnly ||
            (kind === "advance" && state.stage === "vote" && state.ballotOpen)
          }
        >
          {label}
        </button>
      </CommandForm>
    ),
    note: (card, select = false) => (
      <NoteCard
        key={card.id}
        data={display}
        locale={locale}
        readOnly={readOnly}
        canMove={canMoveNotes(context)}
        canHide={
          facilitator &&
          !readOnly &&
          !archived &&
          moderatedStages.includes(state.stage)
        }
        pending={ui.pending}
        dragging={drag.draggedId() === card.id}
        card={card}
        select={select}
        rootId={rootId}
        onCapture={(card) =>
          capture(card, topics.find((topic) => topic.notes.includes(card.id)))
        }
      />
    ),
    evidence: (topic) => (
      <Evidence data={display} locale={locale} topic={topic} />
    ),
    actionCard: (proposal, historical = false) => (
      <ActionCard
        key={proposal.id}
        data={display}
        locale={locale}
        readOnly={readOnly}
        proposal={proposal}
        historical={historical}
        pending={ui.pending}
      />
    ),
    viewHref(values = {}) {
      let query = new URLSearchParams(values);
      if (readOnly && !archived) {
        query.set("step", state.stage);
      }
      return (
        routes.board.href({ boardId: data.board.id }) +
        (query.size ? `?${query}` : "")
      );
    },
    viewTopic: events.viewTopic,
    showAllActions() {
      ui.filter = "all";
      context.update();
    },
    openNote: editors.openNote,
    closeNote: editors.closeNote,
    discardNote: editors.discardNote,
    capture,
    recordDecision,
    persist: editors.persist,
    refresh: (announce) => void refreshSession(context, announce),
    copy: (value) => void clipboard.copy(value),
    copyInvite: () => void clipboard.copyInvite(inviteUrl),
    inviteCopy: ui.inviteCopy,
    summaryText: () =>
      buildSummaryText({
        boardTitle: data.board.title,
        closure: state.closure,
        closureVersion: state.closureVersion,
        ranked,
        cards: data.cards,
        categories: data.categories,
        members: data.members,
        t,
        locale,
      }),
    inviteUrl,
  };
}
