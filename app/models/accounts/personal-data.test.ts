import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { toPersonalData, type MemberRow } from "./personal-data.ts";

const member = (overrides: Partial<MemberRow>): MemberRow => ({
  memberId: "m1",
  boardId: "b1",
  title: "Retro",
  role: "participant",
  displayName: "Sam",
  avatar: null,
  accountId: null,
  ...overrides,
});

describe("toPersonalData", () => {
  it("puts each note under its own member's board, and sorts boards by title", () => {
    let data = toPersonalData(
      { id: "a1", email: "sam@example.com", createdAt: 0 },
      [member({ memberId: "m1", title: "Zeta", accountId: "a1" }), member({ memberId: "m2", boardId: "b2", title: "Alpha" })],
      [
        { memberId: "m1", body: "Ship it", is_anonymous: 1, created_at: "2026-01-01" },
        { memberId: "m2", body: "More tests", is_anonymous: 0, created_at: "2026-01-02" },
      ],
      new Date("2026-12-10T00:00:00Z"),
    );
    assert.deepEqual(data.account, { email: "sam@example.com", createdAt: "1970-01-01T00:00:00.000Z" });
    assert.deepEqual(data.boards.map((b) => [b.title, b.linkedToAccount, b.notes.map((n) => n.text)]), [
      ["Alpha", false, ["More tests"]],
      ["Zeta", true, ["Ship it"]],
    ]);
    assert.equal(data.boards[1].notes[0].postedWithoutName, true);
    assert.equal(data.exportedAt, "2026-12-10T00:00:00.000Z");
  });

  it("exports a signed-out browser's boards with no account", () => {
    assert.equal(toPersonalData(null, [member({})], [], new Date()).account, null);
  });
});
