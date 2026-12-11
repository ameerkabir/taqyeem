import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { readFileSync } from "node:fs";
import { world } from "../test/sign-in-world.ts";

function head(html: string) {
  return html.slice(html.indexOf("<head>"), html.indexOf("</head>"));
}

function structuredData(html: string) {
  let match = html.match(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/);
  assert.ok(match, "home page has structured data");
  return JSON.parse(match[1]);
}

describe("search listing", () => {
  it("gives the English home page a searchable title, canonical and language alternates", async () => {
    let html = head(await (await (await world()).browser().call("/")).text());
    assert.ok(html.includes("<title>Qul Rayak · Free retrospective tool for teams"));
    assert.ok(html.includes('<meta name="description" content="Run free team retrospectives'));
    assert.ok(html.includes('rel="canonical" href="https://qulrayak.com/"'));
    assert.ok(html.includes('hreflang="ar" href="https://qulrayak.com/?lang=ar"'));
    assert.ok(html.includes('hreflang="en" href="https://qulrayak.com/"'));
    assert.ok(html.includes('hreflang="x-default" href="https://qulrayak.com/"'));
    let data = structuredData(html);
    assert.equal(data["@type"], "WebApplication");
    assert.equal(data.offers.price, "0");
  });

  it("serves the Arabic home page at ?lang=ar with no cookie or Arabic browser", async () => {
    let response = await (await world()).browser().call("/?lang=ar");
    let html = await response.text();
    assert.ok(html.includes('lang="ar" dir="rtl"'));
    assert.ok(head(html).includes('rel="canonical" href="https://qulrayak.com/?lang=ar"'));
    assert.ok(head(html).includes("<title>قول رايك ·"));
    assert.ok(response.headers.get("Set-Cookie")?.startsWith("taqyeem_lang="));
    // The language switcher must not send the visitor back to ?lang=ar.
    assert.ok(html.includes('name="returnTo" value="/"'));
  });

  it("keeps private pages out of search: no canonical or alternates", async () => {
    let html = head(await (await (await world()).browser().call("/boards")).text());
    assert.ok(html.includes('name="robots" content="noindex, nofollow"'));
    assert.ok(!html.includes('rel="canonical"'));
    assert.ok(!html.includes("hreflang="));
  });

  it("lists both home page languages in the sitemap named by robots.txt", () => {
    let robots = readFileSync("public/robots.txt", "utf8");
    assert.ok(robots.includes("Sitemap: https://qulrayak.com/sitemap.xml"));
    let sitemap = readFileSync("public/sitemap.xml", "utf8");
    assert.ok(sitemap.includes("<loc>https://qulrayak.com/</loc>"));
    assert.ok(sitemap.includes("<loc>https://qulrayak.com/?lang=ar</loc>"));
  });
});
