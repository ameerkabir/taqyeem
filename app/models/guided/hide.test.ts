import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { testDatabase } from "../../test/dependencies.ts";
import { createBoard } from "../boards/create.ts";
import { createCard } from "../cards/card.ts";
import { joinBoard } from "../boards/join.ts";
import { readSession, createSession, commandSession, topics, CommandError } from "./session.ts";
import { viewerPayload } from "../../actions/guided/payload.ts";

// #21: the facilitator hides a note from the team, or shows it again.

async function fixture() {
  let db = await testDatabase();
  let created = await createBoard(db, {
    title: "Retro",
    organiserDisplayName: "Facilitator",
    categoryLabels: ["Good", "Bad"],
  });
  let id = created.board.id;
  let owner = created.organiser.id;
  let author = await joinBoard(db, id, "Author");
  let other = await joinBoard(db, id, "Other");
  assert.ok(author?.ok && other?.ok);
  await createSession(db, id);
  let note = async (memberId: string, body: string, isAnonymous = false) => {
    let noteId = crypto.randomUUID();
    await createCard(
      db,
      { id: noteId, boardId: id, memberId, categoryId: created.categories[0].id, body, isAnonymous },
      crypto.randomUUID(),
      { maxCards: 100, windowMs: 1000 },
    );
    return noteId;
  };
  let offensive = await note(author.member.id, "Offensive remark", true);
  let fine = await note(owner, "Standups ran long");
  let read = async () => (await readSession(db, id))!;
  let command = async (kind: string, fields: Record<string, unknown> = {}, actor = owner) =>
    commandSession(db, id, actor, {
      id: crypto.randomUUID(),
      revision: (await read()).revision,
      kind,
      ...fields,
    });
  let rejects = async (run: () => Promise<unknown>, code: string) => {
    try {
      await run();
      assert.fail(`expected ${code}`);
    } catch (error) {
      assert.ok(error instanceof CommandError, String(error));
      assert.equal(error.code, code);
    }
  };
  let hide = (card: string, actor = owner) => command("hide-note", { card, value: true }, actor);
  let show = (card: string, actor = owner) => command("hide-note", { card, value: false }, actor);
  return {
    id, owner, author: author.member.id, other: other.member.id,
    offensive, fine, read, command, rejects, hide, show,
  };
}

describe("hiding a note", () => {
  it("is for the facilitator only", async () => {
    let f = await fixture();
    await f.rejects(() => f.hide(f.offensive, f.author), "forbidden");
    await f.rejects(() => f.hide(f.offensive, f.other), "forbidden");
    assert.equal((await f.read()).cards.length, 2);
  });

  it("takes the note out of play, and shows it only to the facilitator and its author", async () => {
    let f = await fixture();
    await f.hide(f.offensive);
    let view = await f.read();
    assert.deepEqual(view.cards.map((c) => c.id), [f.fine]);
    assert.deepEqual(view.hiddenCards?.map((c) => c.id), [f.offensive]);
    assert.ok(!topics(view).some((topic) => topic.notes.includes(f.offensive)));

    let facilitator = viewerPayload(view, f.owner);
    assert.deepEqual(facilitator.hiddenCards.map((c) => c.id), [f.offensive]);
    // Still anonymous to the facilitator.
    assert.equal(facilitator.hiddenCards[0].memberId, "");
    let author = viewerPayload(view, f.author);
    assert.deepEqual(author.hiddenCards.map((c) => c.id), [f.offensive]);
    assert.equal(author.hiddenCards[0].memberId, f.author);
    let other = viewerPayload(view, f.other);
    assert.deepEqual(other.hiddenCards, []);
    assert.ok(!JSON.stringify(other).includes("Offensive remark"));
  });

  it("shows it again as its own topic", async () => {
    let f = await fixture();
    await f.hide(f.offensive);
    await f.show(f.offensive);
    let view = await f.read();
    assert.equal(view.cards.length, 2);
    assert.deepEqual(view.hiddenCards, []);
    assert.ok(topics(view).some((topic) => topic.id === f.offensive));
    // Showing a note that is not hidden, or hiding one that is, is refused.
    await f.rejects(() => f.show(f.offensive), "invalid");
    await f.hide(f.offensive);
    await f.rejects(() => f.hide(f.offensive), "invalid");
  });

  it("takes the note out of its theme, and drops a theme it leaves empty", async () => {
    let f = await fixture();
    await f.command("advance");
    await f.command("theme", { title: "Mixed", notes: [f.offensive, f.fine] });
    await f.hide(f.offensive);
    let view = await f.read();
    assert.deepEqual(view.state.themes.map((t) => t.notes), [[f.fine]]);
    await f.hide(f.fine);
    assert.deepEqual((await f.read()).state.themes, []);
  });

  it("gives back votes cast on a topic that disappears", async () => {
    let f = await fixture();
    await f.command("advance");
    await f.command("advance");
    let ballot = (await f.read()).state.ballot;
    await f.command("vote", { topic: f.offensive, ballot, value: true }, f.other);
    await f.command("vote", { topic: f.fine, ballot, value: true }, f.other);
    await f.hide(f.offensive);
    let view = await f.read();
    assert.deepEqual(view.state.votes[f.other], [f.fine]);
  });

  it("is refused when the note's topic already has a decision, and after Discuss", async () => {
    let f = await fixture();
    await f.command("advance");
    await f.command("advance");
    let view = await f.read();
    await f.command("ballot", { ballot: view.state.ballot, value: false });
    await f.command("advance");
    await f.command("decision", { topic: f.fine, text: "Shorter standups" });
    await f.rejects(() => f.hide(f.fine), "recorded");
    // A topic with nothing recorded can still be hidden in Discuss.
    await f.hide(f.offensive);
    await f.command("advance");
    await f.rejects(() => f.show(f.offensive), "forbidden");
  });

  it("keeps hidden notes out of the meeting record", async () => {
    let f = await fixture();
    await f.hide(f.offensive);
    await f.command("advance");
    await f.command("advance");
    let view = await f.read();
    await f.command("ballot", { ballot: view.state.ballot, value: false });
    await f.command("advance");
    await f.command("advance");
    await f.command("advance");
    let closed = await f.read();
    assert.equal(closed.state.stage, "summary");
    assert.deepEqual(closed.state.closure?.cards.map((c) => c.id), [f.fine]);
  });
});
