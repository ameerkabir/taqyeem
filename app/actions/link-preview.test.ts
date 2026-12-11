import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { createAppRouter } from "../router.ts";
import { createLocalPasscodes } from "../models/passcodes/service.ts";
import { testDatabase } from "../test/dependencies.ts";

// What WhatsApp, Slack and others show for a shared link (#9): generic everywhere, and the
// board's name only on the invitation to a board without a passcode.

const origin = "https://qulrayak.com";
const title = "Sprint 12 retro";

async function app() {
  let db = await testDatabase();
  let passcodes = createLocalPasscodes();
  let router = createAppRouter({
    db,
    sessionSecret: "preview-test-secret",
    config: { appEnv: "test" },
    waitUntil() {},
    passcodes,
    boardEvents: { async changed() {}, async accessChanged() {}, async deleted() {} },
  });
  /** A browser that keeps its cookies; a preview bot is a fresh one. */
  function visitor(language = "en") {
    let jar = new Map<string, string>();
    async function request(path: string, fields?: Record<string, string>) {
      let headers = new Headers({ "Accept-Language": language });
      if (jar.size) {
        headers.set("Cookie", [...jar].map(([k, v]) => `${k}=${v}`).join("; "));
      }
      let response = await router.fetch(
        new Request(origin + path, {
          method: fields ? "POST" : "GET",
          headers,
          body: fields ? new URLSearchParams(fields) : undefined,
        }),
      );
      for (let cookie of response.headers.getSetCookie()) {
        let [pair] = cookie.split(";");
        let at = pair.indexOf("=");
        jar.set(pair.slice(0, at), pair.slice(at + 1));
      }
      return response;
    }
    /** Follows redirects the way a link-preview bot does, and returns the final page. */
    async function open(path: string) {
      let response = await request(path);
      for (let hops = 0; response.status === 303 && hops < 5; hops++) {
        response = await request(response.headers.get("Location")!);
      }
      return response.text();
    }
    return { request, open };
  }
  async function board(passcode = "") {
    let owner = visitor();
    let created = await owner.request("/boards/new", {
      title,
      organiserDisplayName: "Facilitator Fatima",
      passcode,
    });
    assert.equal(created.status, 303);
    return { owner, path: created.headers.get("Location")!.split("?")[0] };
  }
  return { visitor, board };
}

function meta(html: string, key: string) {
  let tag = html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`));
  return tag?.[1];
}

describe("link previews", () => {
  it("describe the product, generically, on ordinary pages", async () => {
    let { visitor } = await app();
    for (let path of ["/boards/new"]) {
      let html = await visitor().open(path);
      assert.equal(meta(html, "og:title"), "Qul Rayak");
      assert.equal(meta(html, "twitter:title"), "Qul Rayak");
      assert.match(meta(html, "og:description") ?? "", /team feedback/);
      assert.equal(meta(html, "og:site_name"), "Qul Rayak");
      assert.equal(meta(html, "og:image"), "https://qulrayak.com/og-image.png");
    }
    let arabic = await visitor("ar").open("/boards/new");
    assert.equal(meta(arabic, "og:title"), "قول رايك");
  });

  it("say what the product is on the home page, for search results too", async () => {
    let { visitor } = await app();
    let html = await visitor().open("/");
    assert.match(meta(html, "og:title") ?? "", /^Qul Rayak · Free retrospective tool/);
    assert.match(meta(html, "description") ?? "", /free team retrospectives/);
    let arabic = await visitor("ar").open("/");
    assert.match(meta(arabic, "og:title") ?? "", /^قول رايك · /);
  });

  it("name an open board on its invitation, and nothing else about it", async () => {
    let { visitor, board } = await app();
    let { path } = await board();
    let html = await visitor().open(path);
    assert.match(meta(html, "og:title") ?? "", /^Join ⁨Sprint 12 retro⁩ on Qul Rayak$/);
    assert.equal(meta(html, "twitter:title"), meta(html, "og:title"));
    assert.match(meta(html, "og:description") ?? "", /invited to share feedback/);
    let tags = html.match(/<meta [^>]*>/g)!.join("\n");
    // Not even who runs it.
    assert.ok(!tags.includes("Fatima"));
  });

  it("never name a board behind a passcode, even to someone who entered it", async () => {
    let { visitor, board } = await app();
    let { path } = await board("sesame-42");

    // A preview bot is stopped at the passcode form, which says nothing about the board.
    let bot = await visitor().open(path);
    assert.ok(!bot.includes(title));
    assert.equal(meta(bot, "og:title"), "Qul Rayak");

    // Someone who entered it still gets a generic preview on the join page.
    let member = visitor();
    await member.request(`${path}/passcode`, { passcode: "sesame-42" });
    let html = await member.open(`${path}/join`);
    assert.ok(html.includes(title), "the page itself shows the board");
    let tags = html.match(/<meta [^>]*>/g)!.join("\n");
    assert.ok(!tags.includes(title));
    assert.equal(meta(html, "og:title"), "Qul Rayak");
  });
});
