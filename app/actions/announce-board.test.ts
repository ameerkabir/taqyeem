import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { createAppRouter } from "../router.ts";
import { testDatabase } from "../test/dependencies.ts";
import type { ViewerPayload } from "./guided/payload.ts";

async function setup() {
  let announced: number[] = [];
  let pending: Promise<unknown>[] = [];
  let router = createAppRouter({
    db: await testDatabase(),
    sessionSecret: "announce-test-secret",
    config: { appEnv: "test" },
    waitUntil(work) {
      pending.push(work);
    },
    boardEvents: {
      async changed(_boardId, revision) {
        announced.push(revision);
      },
    },
  });
  let post = (path: string, fields: Record<string, string>, cookie?: string) => {
    return router.fetch(`http://localhost${path}`, {
      method: "POST",
      headers: { Accept: "application/json", ...(cookie ? { Cookie: cookie } : {}) },
      body: new URLSearchParams(fields),
    });
  };
  let cookieFrom = (response: Response) => {
    return response.headers
      .getSetCookie()
      .find((value) => value.startsWith("taqyeem_session="))!
      .split(";")[0];
  };
  let created = await post("/boards/new", { title: "Announce", organiserDisplayName: "Owner" });
  let path = created.headers.get("Location")!;
  let owner = cookieFrom(created);
  let read = async () => {
    let response = await router.fetch(`http://localhost${path}/session`, {
      headers: { Cookie: owner, Accept: "application/json" },
    });
    return (await response.json()) as ViewerPayload;
  };
  await post(
    `${path}/commands`,
    { id: crypto.randomUUID(), revision: String((await read()).revision), kind: "configure", choice: "classic" },
    owner,
  );
  /** The announcements made since the last call. */
  let drain = async () => {
    await Promise.all(pending.splice(0));
    return announced.splice(0);
  };
  await drain();
  return { post, path, owner, read, drain, cookieFrom };
}

describe("announcing changes made outside commands", () => {
  it("announces the new revision after joining and after a note is added, edited and deleted", async () => {
    let f = await setup();
    let expectAnnounced = async () => {
      let { revision } = await f.read();
      assert.deepEqual(await f.drain(), [revision]);
    };

    await f.post(`${f.path}/join`, { displayName: "Reader" });
    await expectAnnounced();

    let categoryId = (await f.read()).categories[0].id;
    let note = { text: "First", categoryId, submissionId: crypto.randomUUID() };
    assert.equal((await f.post(`${f.path}/new`, note, f.owner)).status, 303);
    await expectAnnounced();

    let cardId = (await f.read()).cards[0].id;
    let edit = { text: "Edited", categoryId };
    assert.equal((await f.post(`${f.path}/cards/${cardId}/edit`, edit, f.owner)).status, 303);
    await expectAnnounced();

    assert.equal((await f.post(`${f.path}/cards/${cardId}/delete`, {}, f.owner)).status, 303);
    await expectAnnounced();
  });

  it("stays quiet when nothing was saved", async () => {
    let f = await setup();
    let rejected = await f.post(
      `${f.path}/new`,
      { text: "", categoryId: "missing", submissionId: crypto.randomUUID() },
      f.owner,
    );
    assert.equal(rejected.status, 400);
    await f.post(`${f.path}/join`, { displayName: "Owner" });
    assert.deepEqual(await f.drain(), []);
  });
});
