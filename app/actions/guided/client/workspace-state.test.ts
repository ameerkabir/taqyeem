import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import type { ViewerPayload } from "../payload.ts";
import {
  canMoveNotes,
  createPropsSync,
  createWorkspaceState,
  notesAllowed,
  viewing,
  type WorkspaceContext,
  type WorkspaceProps,
} from "./workspace-state.ts";

function payload(stage = "collect", revision = 1, notesOpen = false) {
  return {
    revision,
    memberId: "owner",
    board: { id: "b1", organiserMemberId: "owner" },
    categories: [{ id: "well" }, { id: "ideas" }],
    state: { stage, notesOpen },
  } as unknown as ViewerPayload;
}

function setup(initial = payload(), extra: Partial<WorkspaceProps> = {}) {
  let props: WorkspaceProps = {
    origin: "http://localhost",
    locale: "en",
    initial,
    ...extra,
  };
  let context: WorkspaceContext = {
    state: createWorkspaceState(props),
    get props() {
      return props;
    },
    signal: new AbortController().signal,
    update() {},
    root() {
      throw new Error("no DOM in this test");
    },
  };
  let setProps = (next: Partial<WorkspaceProps>) => {
    props = { ...props, ...next };
  };
  return { context, setProps };
}

describe("workspace state", () => {
  it("lets the organiser add and move notes while collecting", () => {
    let { context } = setup();
    assert.equal(notesAllowed(context), true);
    assert.equal(canMoveNotes(context), true);
  });

  it("accepts notes after Collect only when reopened", () => {
    assert.equal(notesAllowed(setup(payload("group")).context), false);
    assert.equal(notesAllowed(setup(payload("group", 1, true)).context), true);
    assert.equal(notesAllowed(setup(payload("vote", 1, true)).context), false);
  });

  it("is read-only when reviewing an earlier step", () => {
    let { context } = setup(payload("vote"), {
      initialView: { category: "", topic: "", filter: "", step: "collect" },
    });
    assert.deepEqual(viewing(context), { stage: "collect", readOnly: true });
    assert.equal(canMoveNotes(context), false);
    assert.equal(notesAllowed(context), false);
  });

  it("adopts newer server props and ignores older ones", () => {
    let { context, setProps } = setup(payload("collect", 3));
    let sync = createPropsSync(context);
    setProps({ initial: payload("group", 2) });
    sync();
    assert.equal(context.state.data.revision, 3);
    setProps({ initial: payload("group", 4) });
    sync();
    assert.equal(context.state.data.revision, 4);
  });

  it("falls back to the first category when the chosen one disappears", () => {
    let { context } = setup();
    context.state.category = "gone";
    createPropsSync(context)();
    assert.equal(context.state.category, "well");
  });
});
