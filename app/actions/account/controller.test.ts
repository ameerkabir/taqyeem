import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { sql } from "remix/data-table";
import { createAppRouter } from "../../router.ts";
import { testDatabase } from "../../test/dependencies.ts";
import type { SignInMessage } from "../../middleware/dependencies.ts";

const origin = "http://localhost";

function cookieOf(response: Response) {
  return response.headers.getSetCookie().find((c) => c.startsWith("taqyeem_session="))?.split(";")[0];
}

async function world(options: { enabled?: boolean; failSend?: boolean } = {}) {
  let db = await testDatabase();
  let sent: SignInMessage[] = [];
  let emailSignIn =
    options.enabled === false
      ? null
      : {
          appUrl: "https://qulrayak.example",
          codeSecret: "test-only-code-secret",
          mail: {
            async send(message: SignInMessage) {
              if (options.failSend) {
                throw new Error("provider down");
              }
              sent.push(message);
            },
          },
        };
  /** One browser: keeps its session cookie between requests. */
  function browser() {
    let cookie = "";
    async function call(path: string, fields?: Record<string, string>, host = "localhost") {
      let headers = new Headers({ "Accept-Language": "en" });
      if (cookie) {
        headers.set("Cookie", cookie);
      }
      if (fields) {
        headers.set("Origin", `http://${host}`);
      }
      let response = await createAppRouter({
        sessionSecret: "test-only-session-secret",
        db,
        config: { appEnv: "test" },
        waitUntil() {},
        emailSignIn,
      }).fetch(
        new Request(`http://${host}${path}`, {
          method: fields ? "POST" : "GET",
          headers,
          body: fields ? new URLSearchParams(fields) : undefined,
        }),
      );
      cookie = cookieOf(response) ?? cookie;
      return response;
    }
    async function ask(email: string, extra: Record<string, string> = {}) {
      return call("/sign-in", { email, ...extra });
    }
    async function signInWithCode(email: string) {
      await ask(email);
      return call("/sign-in/code", { code: sent.at(-1)!.code });
    }
    async function signInWithLink(email: string) {
      await ask(email);
      return call("/sign-in/link", { token: new URL(sent.at(-1)!.link).searchParams.get("token")! });
    }
    return { call, ask, signInWithCode, signInWithLink };
  }
  /** As if the last email was sent long enough ago to send another. */
  let waitForResend = () => db.exec(sql`UPDATE email_auth_entries SET created_at = created_at - 120`);
  return { db, sent, browser, waitForResend };
}

async function createBoard(b: { call(path: string, fields?: Record<string, string>): Promise<Response> }, title: string) {
  let created = await b.call("/boards/new", { title, organiserDisplayName: "Sam" });
  assert.equal(created.status, 303);
  return created.headers.get("Location")!;
}

describe("email sign-in (spike)", () => {
  it("brings the facilitator's board to another device with the emailed code", async () => {
    let w = await world();
    let laptop = w.browser();
    let path = await createBoard(laptop, "Sprint 14 retro");

    let asked = await laptop.ask("Sam@Example.com ");
    assert.equal(asked.headers.get("Location"), "/sign-in/code");
    assert.equal(w.sent[0].to, "sam@example.com");
    assert.match(w.sent[0].code, /^\d{6}$/);
    assert.ok((await (await laptop.call("/sign-in/code")).text()).includes("sam@example.com"));
    let done = await laptop.call("/sign-in/code", { code: w.sent[0].code });
    assert.equal(done.headers.get("Location"), "/boards");
    let mine = await (await laptop.call("/boards")).text();
    assert.ok(mine.includes("Sprint 14 retro"));
    assert.ok(mine.includes("sam@example.com"));

    let phone = w.browser();
    assert.ok(!(await (await phone.call("/boards")).text()).includes("Sprint 14 retro"));
    await w.waitForResend();
    await phone.signInWithCode("sam@example.com");
    let onPhone = await (await phone.call("/boards")).text();
    assert.ok(onPhone.includes("Sprint 14 retro"));
    assert.ok(onPhone.includes("Facilitator"));
    assert.equal((await phone.call(path)).status, 200);
  });

  it("signs in with the link too, after a button press", async () => {
    let w = await world();
    let b = w.browser();
    await b.ask("a@example.com");
    let link = new URL(w.sent[0].link);
    for (let i = 0; i < 2; i++) {
      let page = await b.call(link.pathname + link.search);
      assert.equal(page.status, 200);
      assert.equal(page.headers.get("Referrer-Policy"), "no-referrer");
    }
    let token = link.searchParams.get("token")!;
    assert.equal((await w.browser().call("/sign-in/link", { token })).status, 303);
    assert.equal((await w.browser().call("/sign-in/link", { token })).status, 400);
  });

  it("builds links from the configured address, not the request's Host", async () => {
    let w = await world();
    await w.browser().call("/sign-in", { email: "a@example.com" }, "evil.example");
    assert.ok(w.sent[0].link.startsWith("https://qulrayak.example/sign-in/link?token="));
  });

  it("returns where sign-in started, kept on the server", async () => {
    let w = await world();
    let b = w.browser();
    let path = await createBoard(b, "Board");
    await b.ask("a@example.com", { returnTo: path });
    assert.ok(!w.sent[0].link.includes(encodeURIComponent(path)));
    let done = await b.call("/sign-in/link", { token: new URL(w.sent[0].link).searchParams.get("token")! });
    assert.equal(done.headers.get("Location"), path);
    let other = w.browser();
    await w.waitForResend();
    await other.ask("b@example.com", { returnTo: "https://evil.example/" });
    let elsewhere = await other.call("/sign-in/code", { code: w.sent[1].code });
    assert.equal(elsewhere.headers.get("Location"), "/boards");
  });

  it("allows three tries at a code, and only the newest code", async () => {
    let w = await world();
    let b = w.browser();
    await b.ask("a@example.com");
    let right = w.sent[0].code;
    let wrong = right === "000000" ? "111111" : "000000";
    let first = await b.call("/sign-in/code", { code: wrong });
    assert.equal(first.status, 400);
    assert.ok((await first.text()).includes("isn't right"));
    await b.call("/sign-in/code", { code: wrong });
    let third = await b.call("/sign-in/code", { code: wrong });
    assert.ok((await third.text()).includes("Too many wrong codes"));
    assert.equal((await b.call("/sign-in/code", { code: right })).status, 400);

    await w.waitForResend();
    await b.ask("a@example.com");
    await w.waitForResend();
    await b.ask("a@example.com");
    assert.equal((await b.call("/sign-in/code", { code: w.sent[1].code })).status, w.sent[1].code === w.sent[2].code ? 303 : 400);
    assert.equal((await b.call("/sign-in/code", { code: w.sent[2].code })).status, 303);
  });

  it("replaces the earlier link when a new email is sent", async () => {
    let w = await world();
    let b = w.browser();
    await b.ask("a@example.com");
    await w.waitForResend();
    await b.ask("a@example.com");
    let old = new URL(w.sent[0].link).searchParams.get("token")!;
    assert.equal((await b.call("/sign-in/link", { token: old })).status, 400);
  });

  it("waits a minute between emails to one address", async () => {
    let w = await world();
    let b = w.browser();
    assert.equal((await b.ask("a@example.com")).status, 303);
    let again = await b.ask("a@example.com");
    assert.equal(again.status, 429);
    assert.ok(Number(again.headers.get("Retry-After")) > 0);
    assert.equal(w.sent.length, 1);
    assert.equal((await b.ask("b@example.com")).status, 303);
  });

  it("does not use codes or links that expired", async () => {
    let w = await world();
    let b = w.browser();
    await b.ask("a@example.com");
    await w.db.exec(sql`UPDATE email_auth_entries SET expires_at = unixepoch() - 1`);
    let late = await b.call("/sign-in/code", { code: w.sent[0].code });
    assert.ok((await late.text()).includes("expired"));
    let token = new URL(w.sent[0].link).searchParams.get("token")!;
    assert.equal((await b.call("/sign-in/link", { token })).status, 400);
  });

  it("stores neither the token nor the code", async () => {
    let w = await world();
    await w.browser().ask("a@example.com");
    let token = new URL(w.sent[0].link).searchParams.get("token")!;
    let rows = (await w.db.exec(sql`SELECT secret FROM email_auth_entries`)).rows as { secret: string }[];
    assert.equal(rows.length, 2);
    for (let { secret } of rows) {
      assert.match(secret, /^[0-9a-f]{64}$/);
      assert.ok(!secret.includes(token) && !secret.includes(w.sent[0].code));
    }
  });

  it("keeps nothing when the email could not be sent", async () => {
    let w = await world({ failSend: true });
    let response = await w.browser().ask("a@example.com");
    assert.equal(response.status, 502);
    assert.equal((await w.db.exec(sql`SELECT * FROM email_auth_entries`)).rows?.length, 0);
  });

  it("rejects unusual addresses and is unavailable when not configured", async () => {
    let w = await world();
    for (let email of ["not an email", "a%b@example.com", "a!b@example.com", "a..b@example.com"]) {
      assert.equal((await w.browser().ask(email)).status, 400, email);
    }
    let off = await world({ enabled: false });
    assert.equal((await off.browser().ask("a@example.com")).status, 503);
  });

  it("signs out but keeps this device's boards", async () => {
    let w = await world();
    let b = w.browser();
    await createBoard(b, "Kept board");
    await b.signInWithCode("a@example.com");
    assert.equal((await b.call("/sign-out", {})).status, 303);
    let page = await (await b.call("/boards")).text();
    assert.ok(page.includes("Kept board"));
    assert.ok(!page.includes("a@example.com"));
  });

  it("does not move a member another account already holds", async () => {
    let w = await world();
    let shared = w.browser();
    await createBoard(shared, "Shared laptop board");
    await shared.signInWithCode("first@example.com");
    await shared.call("/sign-out", {});
    await shared.signInWithCode("second@example.com");
    let stranger = w.browser();
    await w.waitForResend();
    await stranger.signInWithCode("second@example.com");
    assert.ok(!(await (await stranger.call("/boards")).text()).includes("Shared laptop board"));
  });
});
