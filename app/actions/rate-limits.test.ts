import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { sql, type Database } from "remix/data-table";
import { createRequestOptions } from "../../server.ts";
import { createAppRouter } from "../router.ts";
import { testDatabase } from "../test/dependencies.ts";
import { configuredLimit, countingLimiter } from "../test/rate-limits.ts";

const hosts = ["https://qulrayak.com", "https://taqyeem.example.workers.dev"];
const office = "203.0.113.10";

// The router the Worker builds, with the limits wrangler.jsonc configures.
async function app() {
  let db = await testDatabase();
  let create = countingLimiter(configuredLimit("CREATE_BOARD_LIMIT").limit);
  let join = countingLimiter(configuredLimit("JOIN_BOARD_LIMIT").limit);
  let options = createRequestOptions(
    {
      APP_ENV: "test",
      SESSION_SECRET: "test-only-session-secret",
      CREATE_BOARD_LIMIT: create.binding,
      JOIN_BOARD_LIMIT: join.binding,
    },
    { waitUntil() {} },
    db,
  );
  async function post(
    path: string,
    fields: Record<string, string>,
    { ip = office, host = hosts[0], cookie = "", language = "en" } = {},
  ) {
    return createAppRouter(options).fetch(
      new Request(host + path, {
        method: "POST",
        headers: {
          "CF-Connecting-IP": ip,
          "Accept-Language": language,
          ...(cookie ? { Cookie: cookie } : {}),
        },
        body: new URLSearchParams(fields),
      }),
    );
  }
  async function createBoard(ip = "198.51.100.1") {
    let response = await post(
      "/boards/new",
      { title: "Retro", organiserDisplayName: "Sam" },
      { ip },
    );
    assert.equal(response.status, 303);
    return {
      join: `${response.headers.get("Location")}/join`,
      cookie: response.headers.getSetCookie()[0].split(";")[0],
    };
  }
  return { db, post, createBoard, create, join, options };
}

async function count(db: Database, table: "boards" | "members") {
  let query = table === "boards"
    ? sql`SELECT COUNT(*) AS n FROM boards`
    : sql`SELECT COUNT(*) AS n FROM members`;
  return Number((await db.exec(query)).rows?.[0].n);
}

describe("board creation limit", () => {
  const board = { title: "Retro", organiserDisplayName: "Sam" };

  it("refuses the sixth board in a minute from one address, on either hostname", async () => {
    let { db, post } = await app();
    for (let i = 0; i < 5; i++) {
      assert.equal((await post("/boards/new", board, { host: hosts[i % 2] })).status, 303);
    }
    for (let host of hosts) {
      let refused = await post("/boards/new", board, { host });
      assert.equal(refused.status, 429);
      assert.equal(refused.headers.get("Retry-After"), "60");
      assert.equal(refused.headers.get("Set-Cookie")?.includes("taqyeem_session") ?? false, false);
      let html = await refused.text();
      assert.ok(html.includes("Too many boards"));
      // A native form: what was typed is still there to resubmit.
      assert.ok(html.includes('value="Retro"'));
    }
    assert.equal(await count(db, "boards"), 5);
    assert.equal((await post("/boards/new", board, { ip: "203.0.113.99" })).status, 303);
  });

  it("answers in Arabic", async () => {
    let { post } = await app();
    for (let i = 0; i < 5; i++) {
      await post("/boards/new", board);
    }
    let html = await (await post("/boards/new", board, { language: "ar" })).text();
    assert.ok(html.includes("أُنشئ عدد كبير من اللوحات"));
  });

  it("does not count a form that fails validation", async () => {
    let { post, create } = await app();
    assert.equal((await post("/boards/new", { title: "", organiserDisplayName: "" })).status, 400);
    assert.deepEqual(create.keys, []);
  });

  it("treats every address in one IPv6 /64 as the same caller", async () => {
    let { post } = await app();
    for (let i = 1; i <= 5; i++) {
      await post("/boards/new", board, { ip: `2001:db8:0:1::${i}` });
    }
    assert.equal((await post("/boards/new", board, { ip: "2001:db8:0:1::99" })).status, 429);
  });
});

describe("join limit", () => {
  it("lets a 30-person office join within a minute, then stops a flood from that address", async () => {
    let { db, post, createBoard } = await app();
    let { join } = await createBoard();
    for (let i = 1; i <= 30; i++) {
      assert.equal((await post(join, { displayName: `Person ${i}` })).status, 303, `person ${i}`);
    }
    for (let i = 31; i <= 60; i++) {
      assert.equal((await post(join, { displayName: `Person ${i}` })).status, 303);
    }
    let before = await count(db, "members");
    for (let host of hosts) {
      let refused = await post(join, { displayName: "One too many" }, { host });
      assert.equal(refused.status, 429);
      assert.equal(refused.headers.get("Retry-After"), "60");
      assert.ok((await refused.text()).includes("Too many join attempts"));
    }
    assert.equal(await count(db, "members"), before);
    let elsewhere = await post(join, { displayName: "From home" }, { ip: "203.0.113.200" });
    assert.equal(elsewhere.status, 303);
    let other = await createBoard("198.51.100.2");
    assert.equal((await post(other.join, { displayName: "Pat" })).status, 303);
  });

  it("counts refused names, so the name check cannot be used freely", async () => {
    let { post, createBoard } = await app();
    let { join } = await createBoard();
    for (let i = 0; i < 60; i++) {
      assert.equal((await post(join, { displayName: "Sam" })).status, 409);
    }
    assert.equal((await post(join, { displayName: "Sam" })).status, 429);
  });

  it("does not count someone already in the board, or an invalid form", async () => {
    let { post, createBoard, join: limiter } = await app();
    let { join, cookie } = await createBoard();
    assert.equal((await post(join, { displayName: "Sam" }, { cookie })).status, 303);
    assert.equal((await post(join, { displayName: "" })).status, 400);
    assert.deepEqual(limiter.keys, []);
  });

  it("tells a visitor in Arabic that a board is full", async () => {
    let { db, post, createBoard, options } = await app();
    let { join } = await createBoard();
    let boardId = join.split("/")[2];
    for (let i = 2; i <= 100; i++) {
      await db.exec(
        sql`INSERT INTO members(id,board_id,display_name,name_key,role) VALUES (${crypto.randomUUID()},${boardId},${`m${i}`},${`m${i}`},'participant')`,
      );
    }
    let page = await createAppRouter(options).fetch(
      new Request(hosts[0] + join, { headers: { "Accept-Language": "ar" } }),
    );
    assert.ok((await page.text()).includes("اكتمل عدد أعضاء"));
    let refused = await post(join, { displayName: "Late" }, { language: "ar" });
    assert.equal(refused.status, 409);
    assert.ok((await refused.text()).includes("اكتمل عدد أعضاء"));
    assert.equal(await count(db, "members"), 100);
  });
});
