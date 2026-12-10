import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { world } from "../test/sign-in-world.ts";

describe("site links", () => {
  it("offers My boards and Account in the header on every page", async () => {
    let b = (await world()).browser();
    for (let path of ["/", "/privacy", "/boards/new", "/sign-in"]) {
      let html = await (await b.call(path)).text();
      let nav = html.match(/<nav[^>]*class="site-nav"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
      assert.ok(nav.includes('href="/boards"'), path);
      assert.ok(nav.includes('href="/account"'), path);
    }
  });

  it("links the account page from My boards once signed in, and from the privacy page", async () => {
    let w = await world();
    let b = w.browser();
    let signedOut = await (await b.call("/boards")).text();
    assert.ok(signedOut.includes('href="/sign-in"'));
    await b.signInWithCode("a@example.com");
    let mine = await (await b.call("/boards")).text();
    assert.match(mine, /a@example\.com[\s\S]*href="\/account"/);
    assert.match(await (await b.call("/privacy")).text(), /<li>[^<]*Account page[\s\S]*?href="\/account"/);
  });
});
