import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { createAppRouter } from "../../router.ts";
import { testDatabase } from "../../test/dependencies.ts";

async function setup() {
  let calls: [string, number][] = [];
  let router = createAppRouter({
    db: await testDatabase(),
    sessionSecret: "board-events-test-secret",
    config: { appEnv: "test" },
    waitUntil() {},
    boardEvents: {
      async accessChanged() {},
      async deleted() {},
      async changed(boardId, revision) {
        calls.push([boardId, revision]);
      },
    },
  });
  let created = await router.fetch("http://localhost/boards/new", {
    method: "POST",
    body: new URLSearchParams({ title: "Events", organiserDisplayName: "Owner" }),
  });
  let path = created.headers.get("Location")!;
  let cookie = created.headers
    .getSetCookie()
    .find((value) => value.startsWith("taqyeem_session="))!
    .split(";")[0];
  let headers = { Cookie: cookie, Accept: "application/json" };
  let state = await router.fetch(`http://localhost${path}/session`, { headers });
  let { revision } = (await state.json()) as { revision: number };
  let configure = (expected: number) =>
    router.fetch(`http://localhost${path}/commands`, {
      method: "POST",
      headers,
      body: new URLSearchParams({
        id: crypto.randomUUID(),
        revision: String(expected),
        kind: "configure",
        choice: "classic",
      }),
    });
  return { calls, configure, revision, boardId: path.split("/").at(-1)! };
}

describe("board events after a guided command", () => {
  it("announces the committed revision", async () => {
    let f = await setup();
    let response = await f.configure(f.revision);
    assert.equal(response.status, 200);
    let view = (await response.json()) as { revision: number };
    assert.deepEqual(f.calls, [[f.boardId, view.revision]]);
  });

  it("stays quiet when the command is rejected", async () => {
    let f = await setup();
    let response = await f.configure(f.revision + 99);
    assert.notEqual(response.status, 200);
    assert.deepEqual(f.calls, []);
  });
});
