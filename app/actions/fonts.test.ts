import * as assert from "remix/assert";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "remix/test";
import { world } from "../test/sign-in-world.ts";
import { PRELOADED_FONTS } from "./document.tsx";

// Fonts arriving late made pages flash in a fallback font on back or refresh.
describe("fonts", () => {
  it("preloads only files that exist and that a stylesheet uses", () => {
    let css = ["public/app.css", "public/fonts/final/fonts.css"]
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    for (let href of PRELOADED_FONTS) {
      assert.ok(existsSync(`public${href}`), href);
      assert.ok(css.includes(href), href);
    }
  });

  it("preloads the fonts and links fonts.css directly", async () => {
    let b = (await world()).browser();
    let html = await (await b.call("/")).text();
    for (let href of PRELOADED_FONTS) {
      assert.match(
        html,
        new RegExp(`<link rel="preload" href="${href}" as="font"`),
      );
    }
    assert.ok(html.includes('href="/fonts/final/fonts.css"'));
    assert.ok(!readFileSync("public/final.css", "utf8").includes("@import"));
  });
});
