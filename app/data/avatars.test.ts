import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import {
  AVATAR_TONES,
  avatarGroups,
  avatars,
  avatarTone,
  findAvatar,
  isAvatarKey,
  nameInitial,
  randomDefaultAvatar,
  readAvatarField,
} from "./avatars.ts";
import { en } from "../i18n/messages/en.ts";
import { ar } from "../i18n/messages/ar.ts";

function form(entries: [string, string][]) {
  let data = new FormData();
  for (let [name, value] of entries) {
    data.append(name, value);
  }
  return data;
}

describe("avatar catalogue", () => {
  it("has unique keys and glyphs, and every group is used", () => {
    assert.equal(new Set(avatars.map((a) => a.key)).size, avatars.length);
    assert.equal(new Set(avatars.map((a) => a.glyph)).size, avatars.length);
    for (let group of avatarGroups) {
      assert.ok(avatars.some((a) => a.group === group), group);
    }
  });

  it("names every avatar and group in both languages", () => {
    for (let avatar of avatars) {
      assert.ok(`avatar.${avatar.key}` in en, avatar.key);
      assert.ok(`avatar.${avatar.key}` in ar, avatar.key);
    }
    for (let group of avatarGroups) {
      assert.ok(`avatar.group.${group}` in en, group);
      assert.ok(`avatar.group.${group}` in ar, group);
    }
  });

  it("leaves out pictures many Muslim members would not want next to their name", () => {
    let excluded = ["dog", "pig", "owl", "mosque", "kaaba", "crescent", "beer", "wine", "dice"];
    for (let key of excluded) {
      assert.equal(findAvatar(key), undefined, key);
    }
    let glyphs = avatars.map((a) => a.glyph).join("");
    for (let glyph of ["🐶", "🐕", "🐷", "🐖", "🦉", "🕌", "🕋", "☪", "🌙", "🍺", "🍷", "🎲"]) {
      assert.ok(!glyphs.includes(glyph), glyph);
    }
  });

  it("always defaults to a non-living avatar", () => {
    for (let r of [0, 0.25, 0.5, 0.999999]) {
      assert.equal(findAvatar(randomDefaultAvatar(() => r))?.group, "things");
    }
  });
});

describe("readAvatarField", () => {
  it("accepts exactly one known key", () => {
    assert.equal(readAvatarField(form([["avatar", "camel"]])), "camel");
  });

  it("treats a missing, unknown or repeated field as no avatar", () => {
    assert.equal(readAvatarField(form([])), null);
    assert.equal(readAvatarField(form([["avatar", "dragon"]])), null);
    assert.equal(readAvatarField(form([["avatar", ""]])), null);
    assert.equal(readAvatarField(form([["avatar", "camel"], ["avatar", "lion"]])), null);
    assert.equal(isAvatarKey("toString"), false);
  });
});

describe("avatar fallbacks", () => {
  it("uses the first character of the name, whole, in any script", () => {
    assert.equal(nameInitial("  sam "), "S");
    assert.equal(nameInitial("ريم"), "ر");
    assert.equal(nameInitial("Émile"), "É");
    assert.equal(nameInitial("👩🏽‍💻 Dev"), "👩🏽‍💻");
    assert.equal(nameInitial("   "), "?");
  });

  it("gives every seed a stable tone in range", () => {
    for (let seed of ["camel", "ريم", "", "Sam"]) {
      let tone = avatarTone(seed);
      assert.equal(tone, avatarTone(seed));
      assert.ok(tone >= 0 && tone < AVATAR_TONES);
    }
  });
});
