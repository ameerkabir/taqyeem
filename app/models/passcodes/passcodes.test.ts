import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { constantTimeEqual, hashPasscode, normalizePasscode, passcodeLengthError, verifyPasscode } from "./hash.ts";
import { attemptLimits, createAttemptGuard, createMemoryAttemptStore } from "./attempts.ts";

describe("passcode hashing", () => {
  it("stores a salted hash that only the same passcode matches", async () => {
    let first = await hashPasscode("open sesame");
    let second = await hashPasscode("open sesame");
    assert.ok(first.startsWith("pbkdf2-sha256$100000$"));
    assert.ok(!first.includes("open sesame"));
    assert.notEqual(first, second);
    assert.equal(await verifyPasscode("open sesame", first), true);
    assert.equal(await verifyPasscode("open sesame ", first), false);
    assert.equal(await verifyPasscode("Open sesame", first), false);
    assert.equal(await verifyPasscode("open sesame", "open sesame"), false);
  });

  it("compares whole buffers", () => {
    let a = new Uint8Array([1, 2, 3]);
    assert.equal(constantTimeEqual(a, new Uint8Array([1, 2, 3])), true);
    assert.equal(constantTimeEqual(a, new Uint8Array([1, 2, 4])), false);
    assert.equal(constantTimeEqual(a, new Uint8Array([1, 2])), false);
    assert.equal(constantTimeEqual(new Uint8Array([1, 2]), a), false);
  });

  it("reads Arabic and Persian digits as digits, and trims", () => {
    assert.equal(normalizePasscode("  ١٢٣۴۵۶ "), "123456");
    assert.equal(normalizePasscode(undefined), "");
  });

  it("requires 6 to 64 characters", () => {
    assert.equal(passcodeLengthError("12345"), "short");
    assert.equal(passcodeLengthError("123456"), null);
    assert.equal(passcodeLengthError("ا".repeat(64)), null);
    assert.equal(passcodeLengthError("ا".repeat(65)), "long");
  });
});

describe("attempt limits", () => {
  async function guard() {
    let clock = { now: 1_000_000_000 };
    let check = createAttemptGuard(createMemoryAttemptStore(), () => clock.now);
    let hash = await hashPasscode("right-one");
    return { clock, attempt: (address: string, passcode: string) => check(address, passcode, hash) };
  }

  it("stops an address after ten wrong tries, even with the right passcode, for ten minutes", async () => {
    let { attempt, clock } = await guard();
    for (let i = 0; i < attemptLimits.perAddress; i++) {
      assert.equal(await attempt("a", "wrong-one"), "wrong");
    }
    assert.equal(await attempt("a", "right-one"), "limited");
    assert.equal(await attempt("b", "right-one"), "ok");
    clock.now += attemptLimits.addressWindowMs;
    assert.equal(await attempt("a", "right-one"), "ok");
  });

  it("does not count right answers, so an office can all enter", async () => {
    let { attempt } = await guard();
    let results = await Promise.all(Array.from({ length: 30 }, () => attempt("office", "right-one")));
    assert.deepEqual([...new Set(results)], ["ok"]);
  });

  it("holds when many guesses arrive at once", async () => {
    let { attempt } = await guard();
    let results = await Promise.all(Array.from({ length: 40 }, () => attempt("a", "wrong-one")));
    assert.equal(results.filter((r) => r === "wrong").length, attemptLimits.perAddress);
    assert.equal(results.filter((r) => r === "limited").length, 30);
  });

  it("stops the whole board after a hundred wrong tries from many addresses", async () => {
    let { attempt, clock } = await guard();
    for (let i = 0; i < attemptLimits.perBoard; i++) {
      assert.equal(await attempt(`address-${i}`, "wrong-one"), "wrong");
    }
    assert.equal(await attempt("fresh", "right-one"), "limited");
    clock.now += attemptLimits.boardWindowMs;
    assert.equal(await attempt("fresh", "right-one"), "ok");
  });
});
