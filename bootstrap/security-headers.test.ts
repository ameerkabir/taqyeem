import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { readFileSync } from "node:fs";
import worker from "../server.ts";
import { createAppRouter } from "../app/router.ts";
import { testDatabase } from "../app/test/dependencies.ts";
import { countingLimiter } from "../app/test/rate-limits.ts";
import { ANALYTICS_BEACON, HSTS, withSecurityHeaders } from "./security-headers.ts";

const env = {
  APP_ENV: "test",
  SESSION_SECRET: "test-only-session-secret",
  DB: {} as D1Database,
  BOARD_ROOM: {} as Cloudflare.Env["BOARD_ROOM"],
  CREATE_BOARD_LIMIT: countingLimiter(100).binding,
  JOIN_BOARD_LIMIT: countingLimiter(100).binding,
  APP_URL: "http://localhost",
  EMAIL_FROM: "sign-in@example.com",
  EMAIL: { send: async () => ({ messageId: "test" }) } as unknown as SendEmail,
};
const ctx = { waitUntil() {} } as unknown as ExecutionContext;

// Through the Worker's own entry point, so removing the wrapper there fails these tests.
function fetchWorker(url: string, init?: RequestInit, overrides: Partial<typeof env> = {}) {
  return worker.fetch(
    new Request(url, init) as Parameters<typeof worker.fetch>[0],
    { ...env, ...overrides },
    ctx,
  );
}

function directives(response: Response) {
  let policy = response.headers.get("Content-Security-Policy") ?? "";
  return new Map(
    policy.split("; ").map((directive) => {
      let [name, ...sources] = directive.split(" ");
      return [name, sources.join(" ")];
    }),
  );
}

function assertProtected(response: Response) {
  let policy = directives(response);
  assert.equal(policy.get("default-src"), "'none'");
  // Only the app's own files and the exact Cloudflare Web Analytics beacon file.
  assert.equal(policy.get("script-src"), `'self' ${ANALYTICS_BEACON}`);
  assert.equal(policy.get("frame-ancestors"), "'none'");
  assert.equal(policy.get("style-src-attr"), "'none'");
  assert.equal(policy.get("form-action"), "'self'");
  assert.equal(policy.get("manifest-src"), "'self'");
  assert.equal(policy.get("base-uri"), "'none'");
  assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(response.headers.get("Referrer-Policy"), "same-origin");
  assert.equal(response.headers.get("X-Frame-Options"), "DENY");
}

describe("security headers", () => {
  it("protect an ordinary page and leave only the home page indexable", async () => {
    let home = await fetchWorker("https://qulrayak.com/");
    assert.equal(home.status, 200);
    assertProtected(home);
    assert.equal(home.headers.get("X-Robots-Tag"), null);
    assert.ok(!(await home.text()).includes('name="robots"'));

    let create = await fetchWorker("https://qulrayak.com/boards/new");
    assert.equal(create.headers.get("X-Robots-Tag"), "noindex, nofollow");
    assert.ok((await create.text()).includes('name="robots"'));
  });

  it("allow the live socket on the host that served the page, on either hostname", async () => {
    for (let host of ["qulrayak.com", "taqyeem.example.workers.dev"]) {
      let response = await fetchWorker(`https://${host}/`);
      assert.equal(directives(response).get("connect-src"), `'self' wss://${host}`);
      assert.ok(directives(response).has("upgrade-insecure-requests"));
    }
    let local = await fetchWorker("http://127.0.0.1:5173/");
    assert.equal(directives(local).get("connect-src"), "'self' ws://127.0.0.1:5173");
    assert.ok(!directives(local).has("upgrade-insecure-requests"));
  });

  it("also cover not-found pages, socket rejections, cross-origin refusals and crashes", async () => {
    let responses = [
      await fetchWorker("https://qulrayak.com/nowhere"),
      await fetchWorker("https://qulrayak.com/boards/x/live"),
      await fetchWorker("https://qulrayak.com/boards/new", {
        method: "POST",
        headers: { "Sec-Fetch-Site": "cross-site" },
      }),
    ];
    let logged = console.error;
    console.error = () => {};
    try {
      responses.push(await fetchWorker("https://qulrayak.com/boards/x", {}, { SESSION_SECRET: "" }));
    } finally {
      console.error = logged;
    }
    assert.deepEqual(responses.map((r) => r.status), [404, 426, 403, 500]);
    for (let response of responses) {
      assertProtected(response);
      assert.equal(response.headers.get("X-Robots-Tag"), "noindex, nofollow");
    }
  });

  it("never let the requested host add to the policy", () => {
    let response = withSecurityHeaders(new Request("https://a;sandbox/x"), new Response("x"));
    assert.equal(directives(response).get("connect-src"), "'self'");
    assert.ok(!directives(response).has("sandbox"));
  });

  it("return a WebSocket upgrade untouched", () => {
    let upgrade = { status: 101 } as Response;
    let request = new Request("https://qulrayak.com/boards/x/live");
    assert.equal(withSecurityHeaders(request, upgrade), upgrade);
  });

  it("keep status, cookies and other headers", () => {
    let original = new Response("x", { status: 303, headers: { Location: "/a" } });
    original.headers.append("Set-Cookie", "a=1");
    original.headers.append("Set-Cookie", "b=2");
    let wrapped = withSecurityHeaders(new Request("https://qulrayak.com/boards/new"), original);
    assert.equal(wrapped.status, 303);
    assert.equal(wrapped.headers.get("Location"), "/a");
    assert.deepEqual(wrapped.headers.getSetCookie(), ["a=1", "b=2"]);
  });

  it("render no inline script that the policy would block", async () => {
    let db = await testDatabase();
    let router = createAppRouter({
      db,
      sessionSecret: "test-only-session-secret",
      config: { appEnv: "test" },
      waitUntil() {},
    });
    let created = await router.fetch(
      new Request("http://localhost/boards/new", {
        method: "POST",
        body: new URLSearchParams({ title: "</script><script>alert(1)</script>", organiserDisplayName: "Sam" }),
      }),
    );
    let path = created.headers.get("Location")!;
    let cookie = created.headers.getSetCookie()[0].split(";")[0];
    for (let url of [path, `${path}/join`, "/boards/new", "/"]) {
      let html = await (
        await router.fetch(
          new Request("http://localhost" + url, { headers: url === path ? { Cookie: cookie } : {} }),
        )
      ).text();
      for (let [, attributes, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
        // Data blocks are never executed; everything else must come from a file.
        if (!/type="application\/(ld\+)?json"/.test(attributes)) {
          assert.equal(body.trim(), "", `${url} has an inline script`);
          assert.ok(attributes.includes('src="/'), `${url} loads a script from elsewhere`);
        }
      }
      assert.ok(!/<[^>]+\sstyle="/.test(html), `${url} uses a style attribute`);
      assert.ok(!/<[^>]+\son[a-z]+="/.test(html), `${url} has an inline event handler`);
    }
  });

  // Pins the reason recorded in docs/decisions/0009, not the header itself (checked above).
  it("is why the referrer policy is not no-referrer: Origin null is refused", async () => {
    // What a browser without Sec-Fetch-Site would send from a form under no-referrer.
    let response = await fetchWorker("https://qulrayak.com/appearance", {
      method: "POST",
      headers: { Origin: "null" },
      body: new URLSearchParams({ appearance: "dark", returnTo: "/" }),
    });
    assert.equal(response.status, 403);
    let sameOrigin = await fetchWorker("https://qulrayak.com/appearance", {
      method: "POST",
      headers: { Origin: "https://qulrayak.com" },
      body: new URLSearchParams({ appearance: "dark", returnTo: "/" }),
    });
    assert.equal(sameOrigin.status, 303);
  });

  it("covers static files too", () => {
    let file = readFileSync(new URL("../public/_headers", import.meta.url), "utf8");
    assert.ok(file.includes("X-Content-Type-Options: nosniff"));
    assert.ok(file.includes("Referrer-Policy: same-origin"));
    assert.ok(file.includes(`Strict-Transport-Security: ${HSTS}`));
  });

  it("ask browsers to stay on HTTPS for this host only, and only when served over HTTPS", async () => {
    let secure = await fetchWorker("https://qulrayak.com/");
    assert.equal(secure.headers.get("Strict-Transport-Security"), "max-age=31536000");
    // Nothing that would be hard to take back.
    assert.ok(!/includeSubDomains|preload/i.test(HSTS));
    let local = await fetchWorker("http://localhost/");
    assert.equal(local.headers.get("Strict-Transport-Security"), null);
  });
});
