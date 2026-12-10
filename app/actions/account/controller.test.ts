import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { sql, type Database } from "remix/data-table";
import { createAppRouter } from "../../router.ts";
import { testDatabase } from "../../test/dependencies.ts";
import type { SignInMail } from "../../middleware/dependencies.ts";

const origin = "http://localhost";

function cookieOf(response: Response) {
  return response.headers.getSetCookie().find((c) => c.startsWith("taqyeem_session="))?.split(";")[0];
}

async function world(options: { appEnv?: string; mail?: SignInMail | null } = {}) {
  let db = await testDatabase();
  let sent: { to: string; link: string }[] = [];
  let mail: SignInMail | null =
    options.mail !== undefined ? options.mail : { send: async (m) => void sent.push(m) };
  /** One browser: keeps its session cookie between requests. */
  function browser() {
    let cookie = "";
    async function call(path: string, fields?: Record<string, string>) {
      let headers = new Headers({ "Accept-Language": "en" });
      if (cookie) {
        headers.set("Cookie", cookie);
      }
      if (fields) {
        headers.set("Origin", origin);
      }
      let response = await createAppRouter({
        sessionSecret: "test-only-session-secret",
        db,
        config: { appEnv: options.appEnv ?? "test" },
        waitUntil() {},
        signInMail: mail,
      }).fetch(
        new Request(origin + path, {
          method: fields ? "POST" : "GET",
          headers,
          body: fields ? new URLSearchParams(fields) : undefined,
        }),
      );
      cookie = cookieOf(response) ?? cookie;
      return response;
    }
    async function signIn(email: string) {
      await call("/sign-in", { email });
      let link = new URL(sent.at(-1)!.link);
      return call("/sign-in/link", { token: link.searchParams.get("token")! });
    }
    return { call, signIn };
  }
  return { db, sent, browser };
}

async function createBoard(b: ReturnType<Awaited<ReturnType<typeof world>>["browser"]>, title: string) {
  let created = await b.call("/boards/new", { title, organiserDisplayName: "Sam" });
  assert.equal(created.status, 303);
  return created.headers.get("Location")!;
}

describe("magic-link sign-in (spike)", () => {
  it("brings the facilitator's board to another device", async () => {
    let w = await world();
    let laptop = w.browser();
    let path = await createBoard(laptop, "Sprint 14 retro");

    let signedIn = await laptop.signIn("Sam@Example.com ");
    assert.equal(signedIn.status, 303);
    assert.equal(signedIn.headers.get("Location"), "/boards");
    assert.equal(w.sent[0].to, "sam@example.com");
    let mine = await (await laptop.call("/boards")).text();
    assert.ok(mine.includes("Sprint 14 retro"));
    assert.ok(mine.includes("sam@example.com"));

    let phone = w.browser();
    assert.ok(!(await (await phone.call("/boards")).text()).includes("Sprint 14 retro"));
    await phone.signIn("sam@example.com");
    let onPhone = await (await phone.call("/boards")).text();
    assert.ok(onPhone.includes("Sprint 14 retro"));
    assert.ok(onPhone.includes("Facilitator"));
    // The phone is now that member: the board opens instead of asking to join.
    assert.equal((await phone.call(path)).status, 200);
  });

  it("does not sign in by opening the link, since mail scanners open links too", async () => {
    let w = await world();
    let b = w.browser();
    await b.call("/sign-in", { email: "a@example.com" });
    let link = new URL(w.sent[0].link);
    for (let i = 0; i < 2; i++) {
      let page = await b.call(link.pathname + link.search);
      assert.equal(page.status, 200);
      assert.equal(page.headers.get("Referrer-Policy"), "no-referrer");
      assert.ok((await page.text()).includes('name="token"'));
    }
    assert.equal((await b.signIn("a@example.com")).status, 303);
  });

  it("uses a link once, and not after it expires", async () => {
    let w = await world();
    let b = w.browser();
    await b.call("/sign-in", { email: "a@example.com" });
    let token = new URL(w.sent[0].link).searchParams.get("token")!;
    assert.equal((await b.call("/sign-in/link", { token })).status, 303);
    let again = await w.browser().call("/sign-in/link", { token });
    assert.equal(again.status, 400);
    assert.ok((await again.text()).includes("expired or was already used"));

    await b.call("/sign-in", { email: "b@example.com" });
    await w.db.exec(sql`UPDATE sign_in_links SET expires_at = unixepoch() - 1 WHERE used_at IS NULL`);
    let late = new URL(w.sent[1].link).searchParams.get("token")!;
    assert.equal((await b.call("/sign-in/link", { token: late })).status, 400);
    assert.equal((await b.call("/sign-in/link", { token: "made-up" })).status, 400);
  });

  it("stores only a hash of the token", async () => {
    let w = await world();
    await w.browser().call("/sign-in", { email: "a@example.com" });
    let token = new URL(w.sent[0].link).searchParams.get("token")!;
    let rows = (await w.db.exec(sql`SELECT token_hash FROM sign_in_links`)).rows as { token_hash: string }[];
    assert.equal(rows.length, 1);
    assert.notEqual(rows[0].token_hash, token);
    assert.match(rows[0].token_hash, /^[0-9a-f]{64}$/);
  });

  it("answers the same for any address, and limits links per address", async () => {
    let w = await world();
    let b = w.browser();
    let page = await b.call("/sign-in", { email: "nobody@example.com" });
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes("Check your email"));
    assert.equal((await b.call("/sign-in", { email: "not an email" })).status, 400);
    for (let i = 0; i < 4; i++) {
      assert.equal((await b.call("/sign-in", { email: "nobody@example.com" })).status, 200);
    }
    assert.equal((await b.call("/sign-in", { email: "nobody@example.com" })).status, 429);
    assert.equal(w.sent.length, 5);
  });

  it("is unavailable without an email provider", async () => {
    let w = await world({ mail: null });
    let response = await w.browser().call("/sign-in", { email: "a@example.com" });
    assert.equal(response.status, 503);
    assert.equal((await w.db.exec(sql`SELECT * FROM sign_in_links`)).rows?.length, 0);
  });

  it("has no email provider in production by default", async () => {
    let db: Database = await testDatabase();
    let response = await createAppRouter({
      sessionSecret: "test-only-session-secret",
      db,
      config: { appEnv: "production" },
      waitUntil() {},
    }).fetch(
      new Request(origin + "/sign-in", {
        method: "POST",
        headers: { Origin: origin },
        body: new URLSearchParams({ email: "a@example.com" }),
      }),
    );
    assert.equal(response.status, 503);
  });

  it("signs out but keeps this device's boards", async () => {
    let w = await world();
    let b = w.browser();
    await createBoard(b, "Kept board");
    await b.signIn("a@example.com");
    assert.equal((await b.call("/sign-out", {})).status, 303);
    let page = await (await b.call("/boards")).text();
    assert.ok(page.includes("Kept board"));
    assert.ok(!page.includes("a@example.com"));
    assert.ok(page.includes("Sign in to keep these boards"));
  });

  it("does not move a member another account already holds", async () => {
    let w = await world();
    let shared = w.browser();
    await createBoard(shared, "Shared laptop board");
    await shared.signIn("first@example.com");
    await shared.call("/sign-out", {});
    await shared.signIn("second@example.com");
    let stranger = w.browser();
    await stranger.signIn("second@example.com");
    assert.ok(!(await (await stranger.call("/boards")).text()).includes("Shared laptop board"));
  });
});
