import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { readFileSync } from "node:fs";
import { createAppRouter } from "../router.ts";
import { testDatabase } from "../test/dependencies.ts";

async function homePage(language: "ar" | "en") {
  let router = createAppRouter({
    db: await testDatabase(),
    sessionSecret: "test-only-session-secret",
    config: { appEnv: "test" },
    waitUntil() {},
  });
  let response = await router.fetch(
    new Request("http://localhost/", { headers: { "Accept-Language": language } }),
  );
  return response.text();
}

function publicFile(path: string) {
  return readFileSync(new URL(`../../public${path}`, import.meta.url));
}

// Width, height and colour type from the PNG header; types 4 and 6 carry an alpha channel.
function png(path: string) {
  let file = publicFile(path);
  return {
    width: file.readUInt32BE(16),
    height: file.readUInt32BE(20),
    alpha: file[25] === 4 || file[25] === 6,
  };
}

describe("header logo", () => {
  it("is a left-to-right home link named Qul Rayak in both languages", async () => {
    for (let language of ["ar", "en"] as const) {
      let html = await homePage(language);
      let link = html.match(/<a\b[^>]*class="brand"[^>]*>[\s\S]*?<\/a>/)?.[0] ?? "";
      assert.match(link, /href="\/"/, language);
      assert.match(link, /aria-label="Qul Rayak"/, language);
      assert.match(link, /<span[^>]*dir="ltr"/, language);
      assert.match(link, /<svg[^>]*aria-hidden="true"/, language);
      assert.match(link, /fill="currentColor"/, language);
      assert.match(link, />qul rayak</, language);
    }
  });
});

describe("icons and link previews", () => {
  it("point only at files that exist", async () => {
    let html = await homePage("en");
    let manifest = JSON.parse(publicFile("/manifest.webmanifest").toString());
    let referenced = [
      ...[...html.matchAll(/<link rel="(?:icon|apple-touch-icon|manifest)" href="([^"]+)"/g)].map(
        (match) => match[1],
      ),
      ...manifest.icons.map((icon: { src: string }) => icon.src),
    ];
    assert.equal(referenced.length, 7);
    for (let path of referenced) {
      assert.ok(publicFile(path).length > 0, path);
    }
  });

  it("have the declared sizes, and Apple and maskable icons are opaque", () => {
    assert.deepEqual(png("/favicon-32.png"), { width: 32, height: 32, alpha: true });
    assert.deepEqual(png("/icon-192.png"), { width: 192, height: 192, alpha: true });
    assert.deepEqual(png("/icon-512.png"), { width: 512, height: 512, alpha: true });
    assert.deepEqual(png("/apple-touch-icon.png"), { width: 180, height: 180, alpha: false });
    assert.deepEqual(png("/icon-maskable-512.png"), { width: 512, height: 512, alpha: false });
  });

  it("share an absolute 1200 by 630 image", async () => {
    let html = await homePage("ar");
    for (let tag of [
      '<meta property="og:image" content="https://qulrayak.com/og-image.png"',
      '<meta name="twitter:image" content="https://qulrayak.com/og-image.png"',
      '<meta name="twitter:card" content="summary_large_image"',
      '<meta name="theme-color" content="#0E5A45"',
    ]) {
      assert.ok(html.includes(tag), tag);
    }
    let { width, height } = png("/og-image.png");
    assert.deepEqual([width, height], [1200, 630]);
  });
});
