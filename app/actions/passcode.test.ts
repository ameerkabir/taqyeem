import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { sql } from "remix/data-table";
import { createAppRouter } from "../router.ts";
import { routes } from "../routes.ts";
import { createBoardAccess } from "../middleware/board-access.ts";
import { createLocalPasscodes } from "../models/passcodes/service.ts";
import { testDatabase } from "../test/dependencies.ts";

const secret = "passcode-test-secret";
const origin = "https://qulrayak.com";
const title = "Secret roadmap";
const code = "sesame-42";

/** A browser: keeps the session cookie and the board cookie it is given. */
function visitor(router: () => ReturnType<typeof createAppRouter>) {
  let jar = new Map<string, string>();
  async function request(
    path: string,
    init: { method?: string; fields?: Record<string, string>; headers?: Record<string, string> } = {},
  ) {
    let headers = new Headers(init.headers);
    if (jar.size) {
      headers.set("Cookie", [...jar].map(([name, value]) => `${name}=${value}`).join("; "));
    }
    if (!headers.has("Accept-Language")) {
      headers.set("Accept-Language", "en");
    }
    let response = await router().fetch(
      new Request(origin + path, {
        method: init.method ?? (init.fields ? "POST" : "GET"),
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
  return { request, jar };
}

async function app() {
  let db = await testDatabase();
  let passcodes = createLocalPasscodes();
  let revoked: [string, number][] = [];
  let router = () =>
    createAppRouter({
      db,
      sessionSecret: secret,
      config: { appEnv: "test" },
      waitUntil() {},
      passcodes,
      boardEvents: {
        async changed() {},
        async deleted() {},
        async accessChanged(boardId, version) {
          revoked.push([boardId, version]);
        },
      },
    });
  async function board(passcode = code) {
    let owner = visitor(router);
    let created = await owner.request("/boards/new", {
      fields: { title, organiserDisplayName: "Facilitator Fatima", passcode },
    });
    assert.equal(created.status, 303);
    let boardId = created.headers.get("Location")!.split("/")[2];
    return { owner, boardId, path: `/boards/${boardId}`, created };
  }
  async function unlock(who: ReturnType<typeof visitor>, path: string, passcode = code) {
    return who.request(`${path}/passcode`, { fields: { passcode } });
  }
  return { db, router, board, unlock, revoked, visitor: () => visitor(router) };
}

/** Everything about the board that must not reach someone without the passcode. */
function assertNothingLeaks(body: string) {
  for (let secretText of [title, "Facilitator Fatima", "What went well", "sesame"]) {
    assert.ok(!body.includes(secretText), `leaked ${secretText}`);
  }
}

// Every route under a board, taken from the route contract so a new one cannot be forgotten.
function boardRoutes(boardId: string) {
  let found: { name: string; method: string; path: string }[] = [];
  function walk(node: object, prefix: string) {
    for (let [key, value] of Object.entries(node)) {
      let route = value as { pattern?: { toString(): string }; method?: string };
      if (route.pattern) {
        let pattern = route.pattern.toString();
        if (pattern.startsWith("/boards/:boardId")) {
          found.push({
            name: prefix + key,
            method: route.method === "ANY" ? "GET" : route.method!,
            path: pattern
              .replace(":boardId", boardId)
              .replace(":cardId", crypto.randomUUID())
              .replace(":proposalId", crypto.randomUUID()),
          });
        }
      } else {
        walk(value as object, `${prefix}${key}.`);
      }
    }
  }
  walk(routes, "");
  return found.filter((route) => !/^passcode\.(index|action)$/.test(route.name));
}

describe("a board with a passcode", () => {
  it("lets nobody without it into any board route, even a member of the board", async () => {
    let { board } = await app();
    let { owner, boardId } = await board();
    // A real member session, but the passcode cookie is gone.
    assert.ok(owner.jar.delete("taqyeem_board"));
    let list = boardRoutes(boardId);
    assert.ok(list.length >= 15, `only ${list.length} board routes found`);
    for (let route of list) {
      let init =
        route.method === "POST"
          ? { method: "POST", fields: { displayName: "Intruder", intent: "remove", kind: "advance" } }
          : { method: route.method };
      let response = await owner.request(route.path, init);
      let label = `${route.method} ${route.name}`;
      if (route.method === "GET") {
        assert.equal(response.status, 303, label);
        assert.ok(response.headers.get("Location")!.startsWith(`/boards/${boardId}/passcode`), label);
      } else {
        assert.equal(response.status, 403, label);
        assert.equal(response.headers.get("X-Access-Reason"), "passcode_required", label);
      }
      assertNothingLeaks(await response.text());

      let json = await owner.request(route.path, {
        ...init,
        headers: { Accept: "application/json" },
      });
      assert.equal(json.status, 403, `JSON ${label}`);
      assertNothingLeaks(await json.text());
    }
    let encoded = `/boards/%${boardId.charCodeAt(0).toString(16)}${boardId.slice(1)}`;
    for (let route of list.filter((r) => r.method === "GET")) {
      assert.equal((await owner.request(route.path, { method: "HEAD" })).status, 303, route.name);
      let spelled = await owner.request(route.path.replace(`/boards/${boardId}`, encoded));
      assert.equal(spelled.status, 303, `encoded ${route.name}`);
      assertNothingLeaks(await spelled.text());
    }
  });

  it("sends a native form post to the passcode form, but not a script's fetch", async () => {
    let { board, visitor } = await app();
    let { path } = await board();
    let post = (mode: string) =>
      visitor().request(`${path}/join`, {
        fields: { displayName: "Pat" },
        headers: { "Sec-Fetch-Mode": mode, "Sec-Fetch-Site": "same-origin" },
      });
    let native = await post("navigate");
    assert.equal(native.status, 303);
    assert.equal(native.headers.get("Location"), `${path}/passcode`);
    let fetched = await post("cors");
    assert.equal(fetched.status, 403);
    assert.equal(fetched.headers.get("X-Access-Reason"), "passcode_required");
  });

  it("does not accept the session cookie as proof of the passcode", async () => {
    let { board, visitor } = await app();
    let { owner, path } = await board();
    let intruder = visitor();
    intruder.jar.set("taqyeem_board", owner.jar.get("taqyeem_session")!);
    assert.equal((await intruder.request(`${path}/join`)).status, 303);
  });

  it("limits the whole board across addresses", async () => {
    let { board, visitor } = await app();
    let { path } = await board();
    let from = (ip: string, passcode: string) =>
      visitor().request(`${path}/passcode`, { fields: { passcode }, headers: { "CF-Connecting-IP": ip } });
    let results = await Promise.all(
      Array.from({ length: 110 }, (_, i) => from(`198.51.100.${i}`, "wrong-guess")),
    );
    assert.equal(results.filter((r) => r.status === 403).length, 100);
    assert.equal(results.filter((r) => r.status === 429).length, 10);
    assert.equal((await from("203.0.113.9", code)).status, 429);
  });

  it("changes nothing when refused", async () => {
    let { db, board, visitor } = await app();
    let { path } = await board();
    await visitor().request(`${path}/join`, { fields: { displayName: "Intruder" } });
    await visitor().request(`${path}/passcode/settings`, { fields: { intent: "remove" } });
    let state = await db.exec(sql`SELECT (SELECT COUNT(*) FROM members) AS members, hash FROM board_passcodes`);
    assert.equal(Number(state.rows?.[0].members), 1);
    assert.ok(state.rows?.[0].hash);
  });

  it("shows a form that reveals nothing, in either language", async () => {
    let { board, visitor } = await app();
    let { path } = await board();
    for (let language of ["en", "ar"]) {
      let response = await visitor().request(`${path}/passcode`, { headers: { "Accept-Language": language } });
      assert.equal(response.status, 200);
      let html = await response.text();
      assertNothingLeaks(html);
      assert.ok(html.includes('type="password"'));
      assert.ok(html.includes(language === "ar" ? "أدخل رمز الدخول" : "Enter the passcode"));
    }
  });

  it("opens with the right passcode, through a cookie scoped to this board", async () => {
    let { board, unlock, visitor } = await app();
    let { path } = await board();
    let guest = visitor();
    let first = await guest.request(`${path}?section=abc`);
    assert.equal(first.headers.get("Location"), `${path}/passcode?section=abc`);
    let response = await unlock(guest, path);
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("Location"), `${path}/join`);
    let cookie = response.headers.getSetCookie().find((c) => c.startsWith("taqyeem_board="))!;
    for (let part of [`Path=${path}`, "HttpOnly", "Secure", "SameSite=Lax"]) {
      assert.ok(cookie.includes(part), `cookie lacks ${part}: ${cookie}`);
    }
    assert.equal((await guest.request(`${path}/join`)).status, 200);
    assert.equal((await guest.request(`${path}/join`, { fields: { displayName: "Pat" } })).status, 303);
    assert.equal((await guest.request(path)).status, 200);
    assert.equal((await guest.request(`${path}/session`, { headers: { Accept: "application/json" } })).status, 200);
    // The passcode alone does not make anyone the facilitator.
    assert.equal((await guest.request(`${path}/passcode/settings`)).status, 403);
  });

  it("gives the same answer for any wrong passcode and sets no cookie", async () => {
    let { board, unlock, visitor } = await app();
    let { path } = await board();
    let bodies: string[] = [];
    for (let attempt of ["nope-nope", "sesame-4", "sesame-42x", "x", ""]) {
      let response = await unlock(visitor(), path, attempt);
      assert.equal(response.status, 403, attempt);
      assert.ok(!response.headers.getSetCookie().some((c) => c.startsWith("taqyeem_board=")));
      let html = await response.text();
      assert.ok(html.includes("That passcode did not work"));
      bodies.push(html.replace(/<script type="application\/json"[\s\S]*?<\/script>/, ""));
    }
    assert.equal(new Set(bodies).size, 1);
  });

  it("limits wrong attempts per address, and then refuses even the right one", async () => {
    let { board, visitor } = await app();
    let { path } = await board();
    let from = (ip: string, passcode: string) =>
      visitor().request(`${path}/passcode`, { fields: { passcode }, headers: { "CF-Connecting-IP": ip } });
    for (let i = 0; i < 10; i++) {
      assert.equal((await from("203.0.113.1", "wrong-guess")).status, 403);
    }
    let limited = await from("203.0.113.1", code);
    assert.equal(limited.status, 429);
    assert.equal(limited.headers.get("Retry-After"), "600");
    assert.ok(!limited.headers.getSetCookie().some((c) => c.startsWith("taqyeem_board=")));
    assert.equal((await from("203.0.113.2", code)).status, 303);
  });

  it("refuses a cookie that is forged, altered, expired or made for another board", async () => {
    let { board, visitor } = await app();
    let first = await board();
    let second = await board("another-code");
    let request = new Request(`${origin}${first.path}`);
    let grants = [
      // Signed with the wrong key.
      await createBoardAccess(["not-the-secret"]).grant(request, first.boardId, 1),
      // Properly signed, but expired.
      await createBoardAccess([secret], () => Date.now() - 31 * 86_400_000).grant(request, first.boardId, 1),
      // Properly signed, for the other board.
      await createBoardAccess([secret]).grant(request, second.boardId, 1),
      // Properly signed, wrong version.
      await createBoardAccess([secret]).grant(request, first.boardId, 2),
    ];
    let values = grants.map((grant) => grant.split(";")[0].split("=").slice(1).join("="));
    values.push(`${values[0]}x`, `${first.boardId}:1:${Date.now() + 1000}`, "");
    for (let value of values) {
      let intruder = visitor();
      intruder.jar.set("taqyeem_board", value);
      let response = await intruder.request(`${first.path}/join`);
      assert.equal(response.status, 303, value);
    }
    // And the genuine one does open it, so the refusals above mean something.
    let genuine = visitor();
    let good = await createBoardAccess([secret]).grant(request, first.boardId, 1);
    genuine.jar.set("taqyeem_board", good.split(";")[0].split("=").slice(1).join("="));
    assert.equal((await genuine.request(`${first.path}/join`)).status, 200);
  });

  it("ends old access when the passcode changes, and closes sockets", async () => {
    let { board, unlock, visitor, revoked } = await app();
    let { owner, path, boardId } = await board();
    let guest = visitor();
    await unlock(guest, path);
    await guest.request(`${path}/join`, { fields: { displayName: "Pat" } });
    assert.equal((await guest.request(path)).status, 200);
    let live = await guest.request(`${path}/live`);
    assert.equal(live.headers.get("X-Live-Passcode-Version"), "1");

    let changed = await owner.request(`${path}/passcode/settings`, {
      fields: { intent: "set", passcode: "brand-new-code" },
    });
    assert.equal(changed.status, 303);
    assert.deepEqual(revoked, [[boardId, 2]]);
    // The facilitator who changed it stays in.
    assert.equal((await owner.request(path)).status, 200);

    for (let route of [path, `${path}/live`, `${path}/session`]) {
      assert.equal((await guest.request(route)).status, 303, route);
    }
    let fetched = await guest.request(`${path}/session`, { headers: { Accept: "application/json" } });
    assert.equal(fetched.headers.get("X-Access-Reason"), "passcode_required");
    assert.equal((await unlock(guest, path, code)).status, 403);
    assert.equal((await unlock(guest, path, "brand-new-code")).status, 303);
    // Still the same member: no second join.
    assert.equal((await guest.request(path)).status, 200);
  });

  it("still ends old access when closing sockets fails", async () => {
    let db = await testDatabase();
    let passcodes = createLocalPasscodes();
    let router = () =>
      createAppRouter({
        db,
        sessionSecret: secret,
        config: { appEnv: "test" },
        waitUntil() {},
        passcodes,
        boardEvents: {
          async changed() {},
          async deleted() {},
          async accessChanged() {
            throw new Error("room unavailable");
          },
        },
      });
    let owner = visitor(router);
    let created = await owner.request("/boards/new", {
      fields: { title, organiserDisplayName: "Sam", passcode: code },
    });
    let path = created.headers.get("Location")!;
    let guest = visitor(router);
    await guest.request(`${path}/passcode`, { fields: { passcode: code } });
    let logged = console.error;
    console.error = () => {};
    try {
      let changed = await owner.request(`${path}/passcode/settings`, {
        fields: { intent: "set", passcode: "brand-new-code" },
      });
      assert.equal(changed.status, 303);
    } finally {
      console.error = logged;
    }
    assert.equal((await guest.request(`${path}/join`)).status, 303);
  });

  it("opens to anyone with the link once removed, and never revives old cookies", async () => {
    let { board, unlock, visitor, revoked } = await app();
    let { owner, path } = await board();
    let guest = visitor();
    await unlock(guest, path);
    assert.equal(
      (await owner.request(`${path}/passcode/settings`, { fields: { intent: "remove" } })).status,
      303,
    );
    // Removing opens access, so there is nothing to close.
    assert.deepEqual(revoked, []);
    assert.equal((await visitor().request(`${path}/join`)).status, 200);
    assert.equal((await visitor().request(`${path}/passcode`)).status, 303);
    await owner.request(`${path}/passcode/settings`, { fields: { intent: "set", passcode: code } });
    assert.equal((await guest.request(`${path}/join`)).status, 303);
  });
});

describe("setting a passcode", () => {
  it("is optional: a board without one behaves as before", async () => {
    let { db, board, visitor } = await app();
    let { path, created } = await board("");
    assert.ok(!created.headers.getSetCookie().some((c) => c.startsWith("taqyeem_board=")));
    assert.equal((await visitor().request(`${path}/join`)).status, 200);
    assert.equal(Number((await db.exec(sql`SELECT COUNT(*) AS n FROM board_passcodes`)).rows?.[0].n), 0);
  });

  it("stores only a hash and lets the creator straight in", async () => {
    let { db, board } = await app();
    let { owner, path } = await board();
    let stored = String((await db.exec(sql`SELECT hash FROM board_passcodes`)).rows?.[0].hash);
    assert.ok(stored.startsWith("pbkdf2-sha256$"));
    assert.ok(!stored.includes(code));
    assert.equal((await owner.request(path)).status, 200);
    let view = await owner.request(`${path}/session`, { headers: { Accept: "application/json" } });
    let text = await view.text();
    assert.ok(!text.includes("pbkdf2") && !text.includes(code));
  });

  it("can be added to an existing board, whose members then need it", async () => {
    let { board, visitor } = await app();
    let { owner, path } = await board("");
    let member = visitor();
    await member.request(`${path}/join`, { fields: { displayName: "Pat" } });
    await owner.request(`${path}/passcode/settings`, { fields: { intent: "set", passcode: code } });
    assert.equal((await member.request(path)).status, 303);
    assert.equal((await owner.request(path)).status, 200);
  });

  it("is for the facilitator only", async () => {
    let { board, unlock, visitor } = await app();
    let { path } = await board();
    let member = visitor();
    await unlock(member, path);
    await member.request(`${path}/join`, { fields: { displayName: "Pat" } });
    for (let intent of ["set", "remove"]) {
      let response = await member.request(`${path}/passcode/settings`, {
        fields: { intent, passcode: "taken-over" },
      });
      assert.equal(response.status, 403, intent);
    }
    assert.equal((await unlock(visitor(), path, code)).status, 303);
  });

  it("rejects short passcodes without creating a board or echoing them", async () => {
    let { db, visitor } = await app();
    let response = await visitor().request("/boards/new", {
      fields: { title, organiserDisplayName: "Sam", passcode: "q7z" },
    });
    assert.equal(response.status, 400);
    let html = await response.text();
    assert.ok(html.includes("Use a passcode of 6 to 64 characters"));
    assert.ok(!html.includes("q7z"));
    assert.equal(Number((await db.exec(sql`SELECT COUNT(*) AS n FROM boards`)).rows?.[0].n), 0);
  });

  it("keeps no board when the passcode cannot be saved", async () => {
    let db = await testDatabase();
    let router = createAppRouter({
      db,
      sessionSecret: secret,
      config: { appEnv: "test" },
      waitUntil() {},
      passcodes: {
        async hash() {
          throw new Error("room unavailable");
        },
        async verify() {
          return "wrong";
        },
      },
    });
    let logged = console.error;
    console.error = () => {};
    try {
      let response = await router.fetch(
        new Request(origin + "/boards/new", {
          method: "POST",
          body: new URLSearchParams({ title, organiserDisplayName: "Sam", passcode: code }),
        }),
      );
      assert.equal(response.status, 500);
    } finally {
      console.error = logged;
    }
    assert.equal(Number((await db.exec(sql`SELECT COUNT(*) AS n FROM boards`)).rows?.[0].n), 0);
  });

  it("still renders a legacy board, whose card list is a sub-request", async () => {
    let { db, board } = await app();
    let { owner, path, boardId } = await board();
    await db.exec(sql`DELETE FROM guided_sessions WHERE board_id = ${boardId}`);
    await db.exec(
      sql`INSERT INTO cards (id, board_id, category_id, member_id, body, is_anonymous, submission_id)
          SELECT ${crypto.randomUUID()}, ${boardId}, c.id, m.id, 'A legacy note', 0, ${crypto.randomUUID()}
          FROM categories c JOIN members m ON m.board_id = c.board_id
          WHERE c.board_id = ${boardId} ORDER BY c.position LIMIT 1`,
    );
    let html = await (await owner.request(path)).text();
    assert.ok(html.includes("A legacy note"));
    assert.ok(html.includes(`href="${path}/passcode/settings"`));
  });

  it("links the facilitator, and only them, to the passcode settings", async () => {
    let { board, unlock, visitor } = await app();
    let { owner, path } = await board();
    assert.ok((await (await owner.request(path)).text()).includes(`href="${path}/passcode/settings"`));
    let member = visitor();
    await unlock(member, path);
    await member.request(`${path}/join`, { fields: { displayName: "Pat" } });
    assert.ok(!(await (await member.request(path)).text()).includes("/passcode/settings"));
  });
});
