import { testDatabase } from "./test/dependencies.ts";
import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { createAppRouter, type AppContext } from "./router.ts";
import { appConfigContext, waitUntilContext, databaseContext } from "./middleware/dependencies.ts";
import { createRequestOptions, sessionSecrets } from "../server.ts";
import { countingLimiter } from "./test/rate-limits.ts";
import type { Database } from "remix/data-table";

async function setup(appEnv = "test", db?: Database) {
  let pending: Promise<unknown>[] = [];
  let execution = {
    waitUntil(work: Promise<unknown>) {
      assert.equal(this, execution);
      pending.push(work);
    },
  };
  let options = createRequestOptions({ APP_ENV: appEnv, SESSION_SECRET: "test-only-session-secret", CREATE_BOARD_LIMIT: countingLimiter(100).binding, JOIN_BOARD_LIMIT: countingLimiter(100).binding }, execution, db ?? (await testDatabase()));
  return { router: createAppRouter(options), pending, options };
}

describe("request dependency boundary", () => {
  it("publishes accurately typed configuration and bound execution helpers", async () => {
    let { router, pending, options } = await setup();
    let work = Promise.resolve();
    router.get("/dependencies", async (context) => {
      let typed: AppContext = context;
      assert.equal(typed.db, options.db);
      assert.equal(context.get(databaseContext), options.db);
      assert.equal((await typed.db.exec("SELECT ? AS answer", [42])).rows?.[0].answer, 42);
      assert.equal(typed.config, options.config);
      assert.equal(context.get(appConfigContext), options.config);
      assert.equal(context.get(waitUntilContext), context.waitUntil);
      context.waitUntil(work);
      return new Response(context.config.appEnv);
    });
    assert.equal(await (await router.fetch("http://localhost/dependencies")).text(), "test");
    assert.deepEqual(pending, [work]);
  });

  it("keeps consecutive and overlapping requests tied to their own execution helper", async () => {
    let first = await setup("first");
    let second = await setup("second");
    let release!: () => void;
    let gate = new Promise<void>((resolve) => { release = resolve; });
    let work = [Promise.resolve(1), Promise.resolve(2)];
    for (let [index, item] of [first, second].entries()) {
      item.router.get("/execution", async (context) => {
        await gate;
        context.waitUntil(work[index]);
        return new Response(context.config.appEnv);
      });
    }
    let responses = [first.router.fetch("http://localhost/execution"), second.router.fetch("http://localhost/execution")];
    release();
    assert.deepEqual(await Promise.all(responses.map(async (r) => (await r).text())), ["first", "second"]);
    await second.router.fetch("http://localhost/execution");
    await first.router.fetch("http://localhost/execution");
    assert.deepEqual(first.pending, [work[0], work[0]]);
    assert.deepEqual(second.pending, [work[1], work[1]]);
  });

  it("preserves boards and signed organiser sessions across fresh routers and native forms", async () => {
    // One database for every request: boards now live in it, not in module memory.
    let db = await testDatabase();
    async function request(path: string, init?: RequestInit) {
      return (await setup("test", db)).router.fetch(`http://localhost${path}`, init);
    }
    let created = await request("/boards/new", {
      method: "POST",
      body: new URLSearchParams({ title: "لوحة اختبار", organiserDisplayName: "منظم" }),
    });
    assert.equal(created.status, 303);
    let location = created.headers.get("Location")!;
    let cookie = created.headers.get("Set-Cookie")!.split(";")[0];
    assert.match(cookie, /^taqyeem_session=/);
    let owner = await request(location, { headers: { Cookie: cookie } });
    assert.equal(owner.status, 200);
    assert.match(await owner.text(), /لوحة اختبار/);
    assert.equal(
      (await request(`${location}/new`, { headers: { Cookie: cookie } }))
        .status,
      403,
    );
    let state = (await (
      await request(`${location}/session`, { headers: { Cookie: cookie } })
    ).json()) as { revision: number };
    assert.equal(
      (
        await request(`${location}/commands`, {
          method: "POST",
          headers: { Cookie: cookie },
          body: new URLSearchParams({
            id: crypto.randomUUID(),
            revision: String(state.revision),
            kind: "configure",
            choice: "classic",
          }),
        })
      ).status,
      303,
    );
    assert.equal(
      (await request(`${location}/new`, { headers: { Cookie: cookie } }))
        .status,
      200,
    );
    // Not a member: page navigations go to the join form.
    let outsider = await request(`${location}/new`);
    assert.equal(outsider.status, 303);
    assert.equal(outsider.headers.get("Location"), `${location}/join`);
    assert.equal((await request(`${location}/status`, {
      method: "POST", headers: { Cookie: cookie, Origin: "https://other.example" },
      body: new URLSearchParams({ status: "closed" }),
    })).status, 403);
  });
});

describe("rotating SESSION_SECRET", () => {
  let limits = () => ({
    CREATE_BOARD_LIMIT: countingLimiter(100).binding,
    JOIN_BOARD_LIMIT: countingLimiter(100).binding,
  });
  let routerWith = (db: Database, env: { SESSION_SECRET: string; SESSION_SECRET_PREVIOUS?: string }) =>
    createAppRouter(createRequestOptions({ APP_ENV: "test", ...limits(), ...env }, { waitUntil() {} }, db));

  it("signs with the current secret and also accepts the previous one", () => {
    assert.deepEqual(sessionSecrets({ SESSION_SECRET: "new" }), ["new"]);
    assert.deepEqual(sessionSecrets({ SESSION_SECRET: "new", SESSION_SECRET_PREVIOUS: "old" }), ["new", "old"]);
    // Blank or repeated previous values add nothing.
    assert.deepEqual(sessionSecrets({ SESSION_SECRET: "new", SESSION_SECRET_PREVIOUS: "  " }), ["new"]);
    assert.deepEqual(sessionSecrets({ SESSION_SECRET: "new", SESSION_SECRET_PREVIOUS: "new" }), ["new"]);
    assert.throws(() => sessionSecrets({ SESSION_SECRET: "" }), /SESSION_SECRET is required/);
  });

  it("keeps members signed in while the old secret is kept as the previous one", async () => {
    let db = await testDatabase();
    let created = await routerWith(db, { SESSION_SECRET: "old-secret" }).fetch(
      new Request("http://localhost/boards/new", {
        method: "POST",
        body: new URLSearchParams({ title: "Board", organiserDisplayName: "Sam" }),
      }),
    );
    assert.equal(created.status, 303);
    let board = created.headers.get("Location")!;
    let cookie = created.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
    let open = (env: { SESSION_SECRET: string; SESSION_SECRET_PREVIOUS?: string }) =>
      routerWith(db, env).fetch(new Request(`http://localhost${board}`, { headers: { Cookie: cookie } }));

    // Rotated, old secret still accepted: the organiser is still in.
    assert.equal((await open({ SESSION_SECRET: "new-secret", SESSION_SECRET_PREVIOUS: "old-secret" })).status, 200);
    // Old secret retired: the old cookie no longer counts, and they are sent to join.
    let retired = await open({ SESSION_SECRET: "new-secret" });
    assert.equal(retired.status, 303);
    assert.match(retired.headers.get("Location") ?? "", /\/join/);
  });
});
