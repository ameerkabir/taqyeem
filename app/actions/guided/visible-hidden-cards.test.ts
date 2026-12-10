import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { visibleHiddenCards } from "./payload.ts";

const view = {
  board: { organiserMemberId: "facilitator" },
  hiddenCards: [
    { id: "1", memberId: "author" },
    { id: "2", memberId: "someone" },
  ],
} as never;

describe("visibleHiddenCards", () => {
  it("shows the facilitator every hidden note", () => {
    assert.deepEqual(
      visibleHiddenCards(view, "facilitator").map((c) => c.id),
      ["1", "2"],
    );
  });

  it("shows an author only their own", () => {
    assert.deepEqual(
      visibleHiddenCards(view, "author").map((c) => c.id),
      ["1"],
    );
  });

  it("shows anyone else nothing", () => {
    assert.deepEqual(visibleHiddenCards(view, "other"), []);
  });
});
