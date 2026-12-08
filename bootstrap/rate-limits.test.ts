import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { createRateLimits } from "./rate-limits.ts";
import { countingLimiter } from "../app/test/rate-limits.ts";

describe("createRateLimits", () => {
  it("keys creation by address and joining by board and address", async () => {
    let create = countingLimiter(1);
    let join = countingLimiter(1);
    let limits = createRateLimits({ createBoard: create.binding, joinBoard: join.binding });
    assert.equal(await limits.createBoard("203.0.113.1"), true);
    assert.equal(await limits.createBoard("203.0.113.1"), false);
    assert.equal(await limits.joinBoard("board-a", "203.0.113.1"), true);
    assert.equal(await limits.joinBoard("board-b", "203.0.113.1"), true);
    assert.equal(await limits.joinBoard("board-a", "203.0.113.2"), true);
    assert.equal(await limits.joinBoard("board-a", "203.0.113.1"), false);
    assert.deepEqual(create.keys, ["203.0.113.1", "203.0.113.1"]);
    assert.equal(join.keys[0], "board-a:203.0.113.1");
  });

  it("lets requests through when the limiter itself fails", async () => {
    let broken = {
      async limit(): Promise<{ success: boolean }> {
        throw new Error("limiter down");
      },
    };
    let limits = createRateLimits({ createBoard: broken, joinBoard: broken });
    let logged = console.error;
    console.error = () => {};
    try {
      assert.equal(await limits.createBoard("x"), true);
      assert.equal(await limits.joinBoard("b", "x"), true);
    } finally {
      console.error = logged;
    }
  });
});
