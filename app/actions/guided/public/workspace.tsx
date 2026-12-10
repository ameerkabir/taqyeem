// The guided session workspace. This file wires the parts together and lays out
// the page; the behaviour lives in ../client and the sections in ./stages.
import { clientEntry, on, type Handle } from "remix/component";
import { createClipboard } from "../client/clipboard.ts";
import { createEditors } from "../client/editors.ts";
import { createNoteDrag } from "../client/note-drag.ts";
import { expandForPrint } from "../client/page-lifecycle.ts";
import { startSync } from "../client/session-sync.ts";
import { createViewEvents } from "../client/view-events.ts";
import {
  canMoveNotes,
  createPropsSync,
  createWorkspaceState,
  initialEditorTopics,
  type WorkspaceContext,
  type WorkspaceProps,
} from "../client/workspace-state.ts";
import { CategorySetup } from "./category-setup.tsx";
import { buildWorkspaceView } from "./workspace-view.tsx";
import { actionsStage } from "./stages/actions-stage.tsx";
import { captureEditors } from "./stages/capture-editors.tsx";
import { budgetSettings, collectStage } from "./stages/collect-stage.tsx";
import { discussStage } from "./stages/discuss-stage.tsx";
import { groupStage } from "./stages/group-stage.tsx";
import {
  boardHeading,
  historyTools,
  legacyEvidence,
  reviewBanner,
  sessionStatus,
  stageHeading,
  stageRail,
} from "./stages/header.tsx";
import { hiddenNotes } from "./stages/hidden-notes.tsx";
import { noteDialog } from "./stages/note-dialog.tsx";
import type { WorkspaceView } from "./stages/types.ts";
import { voteStage } from "./stages/vote-stage.tsx";

export const Workspace = clientEntry(
  "/app/actions/guided/public/workspace.tsx#Workspace",
  function Workspace(handle: Handle<WorkspaceProps>) {
    // Keys are reconciled in sibling arrays by the installed Remix runtime.
    // This Remix version matches keys in sibling arrays; changing board/member remounts the editor subtree.
    return () => [
      <SessionWorkspace
        key={`${handle.props.initial.board.id}:${handle.props.initial.memberId}`}
        {...handle.props}
      />,
    ];
  },
);

function SessionWorkspace(handle: Handle<WorkspaceProps>) {
  const rootId = handle.id;
  const root = () => document.getElementById(rootId)!;
  const context: WorkspaceContext = {
    state: createWorkspaceState(handle.props),
    get props() {
      return handle.props;
    },
    signal: handle.signal,
    update: () => void handle.update(),
    root,
  };
  const syncProps = createPropsSync(context);
  const editors = createEditors(context);
  const events = createViewEvents(context, editors);
  const clipboard = createClipboard(context);
  const drag = createNoteDrag({
    boardId: () => context.state.data.board.id,
    cards: () => context.state.data.cards,
    canMove: () => canMoveNotes(context) && !context.state.pending,
    root,
    update: context.update,
  });
  const initialTopics = initialEditorTopics(handle.props);

  // Browser only: runs after the first client render.
  handle.queueTask(() => {
    root().dataset.enhanced = "true";
    editors.resume();
    startSync(context);
    // Forms outside the workspace (language, theme) reload the page.
    document.addEventListener(
      "submit",
      (event) => {
        if (
          event.target instanceof HTMLFormElement &&
          !root().contains(event.target)
        ) {
          editors.persist();
        }
      },
      { capture: true, signal: handle.signal },
    );
    window.addEventListener("beforeunload", editors.persist, {
      signal: handle.signal,
    });
    expandForPrint(
      root,
      "details.evidence,details.summary-agreement",
      handle.signal,
    );
    handle.update();
  });

  return () => {
    syncProps();
    const view = buildWorkspaceView(context, {
      editors,
      events,
      clipboard,
      drag,
      rootId,
      initialTopics,
    });
    return (
      <main
        id={rootId}
        class="workspace"
        data-stage={view.state.stage}
        data-shared-stage={view.data.state.stage}
        data-review={view.readOnly ? "true" : "false"}
        data-setup={
          view.state.categorySetup?.confirmed === false ? "pending" : "ready"
        }
        aria-busy={view.pending}
        mix={[
          on("dragstart", (event) => drag.handlers.dragStart(event)),
          on("dragover", (event) => drag.handlers.dragOver(event)),
          on("dragleave", (event) => drag.handlers.dragLeave(event)),
          on("dragend", () => drag.handlers.dragEnd()),
          on("drop", (event) => drag.handlers.drop(event)),
          on("submit", (event) => events.onSubmit(event, event.submitter)),
          on("change", (event) => events.onChange(event.target)),
          on("input", (event) => events.onInput(event.target)),
        ]}
      >
        {sections(view)}
        {noteDialog(view, root)}
      </main>
    );
  };
}

/** The page content for the stage on screen. */
function sections(view: WorkspaceView) {
  const { stage, categorySetup } = view.state;
  return [
    boardHeading(view),
    historyTools(view),
    legacyEvidence(view),
    categorySetup?.confirmed === false ? (
      <CategorySetup
        data={view.data}
        locale={view.locale}
        pending={view.pending}
        error={view.error}
      />
    ) : (
      <>
        {stageRail(view)}
        {reviewBanner(view)}
        {sessionStatus(view)}
        {stageHeading(view)}
        {stage === "collect" && collectStage(view)}
        {budgetSettings(view)}
        {stage === "group" && groupStage(view)}
        {stage === "vote" && voteStage(view)}
        {stage === "discuss" && discussStage(view)}
        {(stage === "actions" || stage === "summary") && actionsStage(view)}
        {hiddenNotes(view)}
        {captureEditors(view)}
      </>
    ),
  ];
}
