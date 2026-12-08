import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { createAppRouter } from "../../router.ts";
import { testDatabase } from "../../test/dependencies.ts";

async function setup() {
  let router = createAppRouter({
    db: await testDatabase(),
    sessionSecret: "live-test-secret",
    config: { appEnv: "test" },
    waitUntil() {},
  });
  let createBoard = async (title: string) => {
    let created = await router.fetch("http://localhost/boards/new", {
      method: "POST",
      body: new URLSearchParams({ title, organiserDisplayName: "Owner" }),
    });
    let cookie = created.headers
      .getSetCookie()
      .find((value) => value.startsWith("taqyeem_session="))!
      .split(";")[0];
    return { url: `http://localhost${created.headers.get("Location")}/live`, cookie };
  };
  return { router, createBoard };
}

describe("live access", () => {
  it("allows members of that board only", async () => {
    let { router, createBoard } = await setup();
    let board = await createBoard("Live");
    let other = await createBoard("Other");
    let status = async (url: string, cookie?: string) => {
      let response = await router.fetch(url, { headers: cookie ? { Cookie: cookie } : {} });
      return response.status;
    };
    assert.equal(await status(board.url, board.cookie), 204);
    assert.equal(await status(board.url), 403);
    assert.equal(await status(board.url, other.cookie), 403);
    assert.equal(await status("http://localhost/boards/nope/live", board.cookie), 404);
  });
});
