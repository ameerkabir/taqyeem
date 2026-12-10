import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { sql, type Database } from "remix/data-table";
import { createAppRouter } from "../router.ts";
import { createLocalPasscodes } from "../models/passcodes/service.ts";
import { testDatabase } from "../test/dependencies.ts";

const origin = "https://qulrayak.com";

function visitor(router: () => ReturnType<typeof createAppRouter>) {
  let jar = new Map<string, string>();
  async function request(
    path: string,
    init: { fields?: Record<string, string>; headers?: Record<string, string> } = {},
  ) {
    let headers = new Headers(init.headers);
    headers.set("Cookie", [...jar].map(([name, value]) => `${name}=${value}`).join("; "));
    if (!headers.has("Accept-Language")) {
      headers.set("Accept-Language", "en");
    }
    let response = await router().fetch(
      new Request(origin + path, {
        method: init.fields ? "POST" : "GET",
        headers,
        body: init.fields ? new URLSearchParams(init.fields) : undefined,
      }),
    );
    for (let cookie of response.headers.getSetCookie()) {
      let [pair] = cookie.split(";");
      let at = pair.indexOf("=");
      jar.set(pair.slice(0, at), pair.slice(at + 1));
    }
    return response;
  }
  async function command(path: string, kind: string, fields: Record<string, string> = {}) {
    let view = (await (
      await request(`${path}/session`, { headers: { Accept: "application/json" } })
    ).json()) as { revision: number };
    let response = await request(`${path}/commands`, {
      fields: { id: crypto.randomUUID(), revision: String(view.revision), kind, ...fields },
    });
    assert.equal(response.status, 303, `${kind}: ${await response.clone().text()}`);
  }
  return { request, command, jar };
}

async function app(events: { deleted?: (boardId: string) => Promise<void> } = {}) {
  let db = await testDatabase();
  let passcodes = createLocalPasscodes();
  let deleted: string[] = [];
  let router = () =>
    createAppRouter({
      db,
      sessionSecret: "delete-test-secret",
      config: { appEnv: "test" },
      waitUntil() {},
      passcodes,
      boardEvents: {
        async changed() {},
        async accessChanged() {},
        deleted: events.deleted ?? (async (boardId) => void deleted.push(boardId)),
      },
    });
  return { db, router, deleted, visitor: () => visitor(router) };
}

/** A board with every kind of record: notes, votes, decisions, actions, two closed meetings. */
async function usedBoard(a: Awaited<ReturnType<typeof app>>, title: string, passcode = "") {
  let owner = a.visitor();
  let created = await owner.request("/boards/new", {
    fields: { title, organiserDisplayName: "Fatima", passcode },
  });
  let path = created.headers.get("Location")!;
  let boardId = path.split("/")[2];
  await owner.command(path, "configure", { choice: "classic" });
  let member = a.visitor();
  if (passcode) {
    await member.request(`${path}/passcode`, { fields: { passcode } });
  }
  await member.request(`${path}/join`, { fields: { displayName: "Pat" } });
  let category = String(
    (await a.db.exec(sql`SELECT id FROM categories WHERE board_id = ${boardId} ORDER BY position`))
      .rows?.[0].id,
  );
  let added = await member.request(`${path}/new`, {
    fields: { text: `Note on ${title}`, categoryId: category, submissionId: crypto.randomUUID() },
  });
  assert.equal(added.status, 303);
  await owner.command(path, "advance"); // group
  await owner.command(path, "advance"); // vote
  await owner.command(path, "ballot", { ballot: "1", value: "false" });
  await owner.command(path, "advance"); // discuss
  await owner.command(path, "advance"); // actions
  await owner.command(path, "advance"); // closed: the first meeting record
  await owner.command(path, "reopen", { version: "1" });
  await owner.command(path, "advance");
  await owner.command(path, "advance");
  let members = await a.db.exec(sql`SELECT id FROM members WHERE board_id = ${boardId}`);
  let ids = [boardId, category, ...members.rows!.map((row) => String(row.id))];
  return { owner, member, path, boardId, ids };
}

/** Every table row that mentions any of these ids or texts, in any column. */
async function traces(db: Database, needles: string[]) {
  let tables = (await db.exec(sql`SELECT name FROM sqlite_master WHERE type = 'table'`)).rows!;
  let found: string[] = [];
  for (let { name } of tables) {
    let rows = (await db.exec({ text: `SELECT * FROM "${name}"`, values: [] })).rows ?? [];
    if (rows.some((row) => needles.some((needle) => JSON.stringify(row).includes(needle)))) {
      found.push(String(name));
    }
  }
  return found.sort();
}

describe("deleting a board", () => {
  it("removes every trace of it, and nothing of another board", async () => {
    let a = await app();
    let doomed = await usedBoard(a, "Doomed board", "sesame-42");
    let kept = await usedBoard(a, "Kept board");
    let before = await traces(a.db, [...doomed.ids, "Doomed board"]);
    // The fixture really did write to every kind of table, so an empty result means something.
    for (let table of [
      "boards", "members", "categories", "cards", "board_passcodes", "browser_sessions",
      "guided_sessions", "guided_command_receipts", "guided_closures",
    ]) {
      assert.ok(before.includes(table), `${table} was not populated: ${before}`);
    }
    let keptBefore = await traces(a.db, kept.ids);

    let response = await doomed.owner.request(`${doomed.path}/delete`, { fields: { confirm: "yes" } });
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("Location"), "/?deleted=1");
    assert.ok(
      response.headers.getSetCookie().some(
        (c) => c.startsWith("taqyeem_board=") && c.includes("Max-Age=0") && c.includes(`Path=${doomed.path}`),
      ),
    );

    assert.deepEqual(await traces(a.db, [...doomed.ids, "Doomed board"]), []);
    assert.deepEqual(await traces(a.db, kept.ids), keptBefore);
    assert.deepEqual(a.deleted, [doomed.boardId]);
    assert.equal((await kept.owner.request(kept.path)).status, 200);
    for (let route of ["", "/join", "/session", "/delete", "/live"]) {
      assert.equal((await doomed.member.request(doomed.path + route)).status, 404, route);
    }
    assert.ok((await (await doomed.owner.request("/?deleted=1")).text()).includes("The board was deleted"));
  });

  it("is for the facilitator only", async () => {
    let a = await app();
    let { path, member, boardId } = await usedBoard(a, "Board");
    for (let who of [member, a.visitor()]) {
      assert.notEqual((await who.request(`${path}/delete`)).status, 200);
      let response = await who.request(`${path}/delete`, { fields: { confirm: "yes" } });
      assert.equal(response.status, 403);
    }
    assert.ok((await traces(a.db, [boardId])).includes("boards"));
    assert.ok(!(await (await member.request(path)).text()).includes(`${path}/delete`));
    assert.deepEqual(a.deleted, []);
  });

  it("asks for confirmation with a form that works without JavaScript", async () => {
    let a = await app();
    let { path, owner, boardId } = await usedBoard(a, "Board");
    assert.ok((await (await owner.request(path)).text()).includes(`href="${path}/delete"`));
    for (let language of ["en", "ar"]) {
      let page = await owner.request(`${path}/delete`, { headers: { "Accept-Language": language } });
      assert.equal(page.status, 200);
      let html = await page.text();
      assert.ok(html.includes(`action="${path}/delete"`) && html.includes('method="post"'));
      assert.ok(/<input[^>]*name="confirm"[^>]*required/.test(html));
      assert.ok(html.includes(language === "ar" ? "حذف هذه اللوحة" : "Delete this board"));
    }
    for (let fields of [{}, { confirm: "no" }] as Record<string, string>[]) {
      let response = await owner.request(`${path}/delete`, { fields });
      assert.equal(response.status, 400);
      assert.ok((await response.text()).includes("Tick the box to confirm"));
    }
    assert.ok((await traces(a.db, [boardId])).includes("boards"));
  });

  it("is refused from another site", async () => {
    let a = await app();
    let { path, owner, boardId } = await usedBoard(a, "Board");
    let response = await owner.request(`${path}/delete`, {
      fields: { confirm: "yes" },
      headers: { "Sec-Fetch-Site": "cross-site" },
    });
    assert.equal(response.status, 403);
    assert.ok((await traces(a.db, [boardId])).includes("boards"));
  });

  it("still succeeds when the room cannot be reached", async () => {
    let a = await app({
      async deleted() {
        throw new Error("room unavailable");
      },
    });
    let { path, owner, ids } = await usedBoard(a, "Board");
    let logged = console.error;
    console.error = () => {};
    try {
      assert.equal((await owner.request(`${path}/delete`, { fields: { confirm: "yes" } })).status, 303);
    } finally {
      console.error = logged;
    }
    assert.deepEqual(await traces(a.db, ids), []);
  });
});

describe("privacy page", () => {
  it("is readable in both languages and linked from where people start", async () => {
    let a = await app();
    let { path } = await usedBoard(a, "Board");
    let stranger = a.visitor();
    for (let language of ["en", "ar"]) {
      let page = await stranger.request("/privacy", { headers: { "Accept-Language": language } });
      assert.equal(page.status, 200);
      assert.ok((await page.text()).includes(language === "ar" ? "ما الذي يُخزَّن" : "What is stored"));
    }
    for (let url of ["/", "/boards/new", `${path}/join`]) {
      assert.ok((await (await stranger.request(url)).text()).includes('href="/privacy"'), url);
    }
  });

  it("states the cookie lifetimes the code really sets", async () => {
    let a = await app();
    let created = await a.visitor().request("/boards/new", {
      fields: { title: "T", organiserDisplayName: "S", passcode: "sesame-42" },
    });
    let locale = await a.visitor().request("/locale", { fields: { locale: "ar", returnTo: "/" } });
    let appearance = await a.visitor().request("/appearance", { fields: { appearance: "dark", returnTo: "/" } });
    let ages = Object.fromEntries(
      [created, locale, appearance]
        .flatMap((response) => response.headers.getSetCookie())
        .map((c) => [c.split("=")[0], Number(/Max-Age=(\d+)/.exec(c)?.[1]) / 86_400]),
    );
    assert.deepEqual(ages, {
      taqyeem_session: 30,
      taqyeem_board: 30,
      taqyeem_lang: 365,
      taqyeem_appearance: 365,
    });
  });
});
