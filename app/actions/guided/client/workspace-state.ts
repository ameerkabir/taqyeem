import type { Locale } from "../../../i18n/locales.ts";
import { createTranslator } from "../../../i18n/translator.ts";
import type { MeetingRecord } from "../../../models/guided/session.ts";
import { reviewStage } from "../../../models/guided/stages.ts";
import { topics as sourceTopics } from "../../../models/guided/topics.ts";
import type { ViewerPayload } from "../payload.ts";
import type { InitialView } from "../public/stages/types.ts";
import { parseActionFilter } from "./action-filter.ts";

export type WorkspaceProps = {
  origin: string;
  initial: ViewerPayload;
  locale: Locale;
  record?: MeetingRecord | null;
  initialView?: InitialView;
};

export type Connection = "connected" | "reconnecting" | "offline";

/** Everything the workspace changes while it is on screen. */
export interface WorkspaceState {
  /** The newest session payload this viewer has. */
  data: ViewerPayload;
  // This viewer's private browsing choices.
  category: string;
  privateTopic: string;
  expanded: boolean;
  filter: string;
  // Feedback about requests.
  status: string;
  /** Whether live updates are arriving; shown quietly in the header. */
  connection: Connection;
  error: string;
  pending: boolean;
  needsJoin: boolean;
  inviteCopy: "idle" | "copied" | "failed";
  // The note editor.
  noteOpened: boolean;
  submission: string;
}

/** What the workspace's modules share. */
export interface WorkspaceContext {
  state: WorkspaceState;
  /** Always the latest props, so read through this rather than copying them. */
  readonly props: WorkspaceProps;
  signal: AbortSignal;
  update(): void;
  root(): HTMLElement;
}

export function createWorkspaceState(props: WorkspaceProps): WorkspaceState {
  let data = props.initial;
  return {
    data,
    category: props.initialView?.category || data.categories[0]?.id || "",
    privateTopic: props.initialView?.topic ?? "",
    expanded: false,
    filter: parseActionFilter(props.initialView?.filter),
    status: "",
    // The page itself just arrived, so start from the calm state.
    connection: "connected",
    error: "",
    pending: false,
    needsJoin: false,
    inviteCopy: "idle",
    noteOpened: false,
    submission: crypto.randomUUID(),
  };
}

/** The topics preselected in the capture editors, fixed at first render. */
export function initialEditorTopics({ initial, initialView }: WorkspaceProps) {
  // HTML option defaults must survive later browsing/polling without retargeting a draft.
  let topics = sourceTopics(initial);
  return {
    capture:
      topics.find((topic) => topic.id === initialView?.capture)?.id ?? "",
    decision: [
      initialView?.decision,
      initialView?.topic,
      initial.state.liveTopic,
    ].find((id) => topics.some((topic) => topic.id === id)),
  };
}

export function translatorFor({ props }: WorkspaceContext) {
  return createTranslator(props.locale);
}

/** The stage on screen and whether it is read-only (a past record or a reviewed earlier step). */
export function viewing({ state, props }: WorkspaceContext) {
  let stage = props.record
    ? ("summary" as const)
    : reviewStage(state.data.state.stage, props.initialView?.step);
  return {
    stage,
    readOnly: !!props.record || stage !== state.data.state.stage,
  };
}

/** Only the organiser can move notes between categories, while collecting on the live stage. */
export function canMoveNotes(context: WorkspaceContext) {
  let { data } = context.state;
  return (
    data.memberId === data.board.organiserMemberId &&
    data.state.stage === "collect" &&
    data.state.categorySetup?.confirmed !== false &&
    data.categories.length > 1 &&
    !viewing(context).readOnly
  );
}

/** Whether the team may add notes right now, on the live stage. */
export function notesAllowed(context: WorkspaceContext) {
  let { state } = context.state.data;
  return (
    !viewing(context).readOnly &&
    state.categorySetup?.confirmed !== false &&
    (state.stage === "collect" ||
      (state.notesOpen === true &&
        (state.stage === "group" || state.stage === "discuss")))
  );
}

/**
 * Returns a function to call on each render. When the server sends new props
 * (a navigation or frame reload) it folds them into the state.
 */
export function createPropsSync(context: WorkspaceContext) {
  let lastInitial = context.props.initial;
  let lastView = JSON.stringify(context.props.initialView);
  return () => {
    let { state, props } = context;
    if (props.initial !== lastInitial) {
      lastInitial = props.initial;
      if (lastInitial.revision >= state.data.revision) {
        state.data = lastInitial;
      }
    }
    let nextView = JSON.stringify(props.initialView);
    if (nextView !== lastView) {
      lastView = nextView;
      let view = props.initialView;
      if (
        view?.category &&
        state.data.categories.some((c) => c.id === view.category)
      ) {
        state.category = view.category;
      }
      state.privateTopic = view?.topic ?? state.privateTopic;
      state.filter = view?.filter ?? state.filter;
    }
    if (!state.data.categories.some((c) => c.id === state.category)) {
      state.category = state.data.categories[0]?.id ?? "";
    }
  };
}
