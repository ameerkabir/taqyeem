import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { nothingRecorded, withoutNote } from "./hide.ts";

const cards = [
  { id: "a", body: "A" },
  { id: "b", body: "B" },
  { id: "c", body: "C" },
];

describe("withoutNote", () => {
  it("drops a note from its theme and keeps the theme while notes remain", () => {
    let state = {
      themes: [{ id: "t", title: "T", notes: ["a", "b"] }],
      votes: {},
      liveTopic: "",
    };
    let after = withoutNote(cards, state, "a");
    assert.deepEqual(after.themes, [{ id: "t", title: "T", notes: ["b"] }]);
    assert.deepEqual(after.vanished, []);
    assert.deepEqual(state.themes[0].notes, ["a", "b"], "input is left alone");
  });

  it("removes an ungrouped note's topic, its votes and the live topic", () => {
    let state = { themes: [], votes: { m: ["a", "b"] }, liveTopic: "a" };
    let after = withoutNote(cards, state, "a");
    assert.deepEqual(after.vanished, ["a"]);
    assert.deepEqual(after.votes, { m: ["b"] });
    assert.equal(after.liveTopic, "b");
    assert.deepEqual(state.votes.m, ["a", "b"], "input is left alone");
  });

  it("removes a theme emptied by the note", () => {
    let state = {
      themes: [{ id: "t", title: "T", notes: ["a"] }],
      votes: { m: ["t"] },
      liveTopic: "c",
    };
    let after = withoutNote(cards, state, "a");
    assert.deepEqual(after.themes, []);
    assert.deepEqual(after.vanished, ["t"]);
    assert.deepEqual(after.votes, { m: [] });
    assert.equal(after.liveTopic, "c");
  });
});

describe("nothingRecorded", () => {
  let empty = { outcomes: {}, decisions: {}, proposals: [] };

  it("allows topics with nothing recorded", () => {
    assert.equal(nothingRecorded(empty, ["a"]), true);
  });

  it("refuses a topic with an outcome, a decision or a proposed action", () => {
    assert.equal(
      nothingRecorded({ ...empty, outcomes: { a: "x" } } as never, ["a"]),
      false,
    );
    assert.equal(
      nothingRecorded({ ...empty, decisions: { a: "x" } } as never, ["a"]),
      false,
    );
    assert.equal(
      nothingRecorded({ ...empty, proposals: [{ topic: "a" }] } as never, [
        "a",
      ]),
      false,
    );
  });
});
