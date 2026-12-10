import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { world } from "../test/sign-in-world.ts";

// Client navigation diffs the next page's <head> into this one by position unless nodes
// are keyed. The robots meta is on some pages only, so unkeyed it shifted every link and
// the stylesheets were swapped and refetched: pages lost their styles on navigation.
describe("document", () => {
  it("keys every head link and script so navigation never swaps stylesheets", async () => {
    let b = (await world()).browser();
    for (let path of ["/", "/boards"]) {
      let html = await (await b.call(path)).text();
      let head = html.slice(html.indexOf("<head>"), html.indexOf("</head>"));
      for (let tag of head.match(/<(link|script)\b[^>]*>/g) ?? []) {
        assert.ok(tag.includes("data-rmx-key="), `${path}: ${tag}`);
      }
    }
  });

  it("keeps the theme, data-js and pressed buttons that preferences.js sets", async () => {
    let b = (await world()).browser();
    let html = await (await b.call("/")).text();
    assert.ok(html.includes('data-rmx-preserve-attrs="data-theme data-js"'));
    assert.equal(
      html.match(/data-appearance="\w+" data-rmx-preserve-attrs="aria-pressed"/g)?.length,
      2,
    );
  });
});
