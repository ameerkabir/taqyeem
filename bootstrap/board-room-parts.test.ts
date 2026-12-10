import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { DatabaseSync } from "node:sqlite";
import { createSqlAttemptStore, type RoomSql } from "./attempt-store.ts";
import { closeOlderThan, ACCESS_ENDED } from "./room-access.ts";
import { addressFingerprint, createBoardPasscodes } from "./board-passcodes.ts";
import { createBoardEvents } from "./board-events.ts";

function roomSql(): RoomSql {
  let db = new DatabaseSync(":memory:");
  return {
    exec(query, ...bindings) {
      let rows = db.prepare(query).all(...(bindings as string[])) as Record<string, unknown>[];
      return { toArray: () => rows };
    },
  };
}

describe("room attempt storage", () => {
  it("counts by time and address, and purges what can no longer count", () => {
    let hour = 3_600_000;
    let store = createSqlAttemptStore(roomSql());
    assert.equal(store.purge(0), null);
    store.record("a", 1000);
    store.record("b", 2000);
    assert.equal(store.count(0), 2);
    assert.equal(store.count(1500), 1);
    assert.equal(store.count(0, "a"), 1);
    assert.equal(store.purge(1000 + hour), 2000 + hour);
    assert.equal(store.count(0), 1);
    assert.equal(store.purge(2000 + hour), null);
    assert.equal(store.count(0), 0);
  });
});

describe("room sockets", () => {
  it("closes only sockets opened under an older passcode version", () => {
    let closed: [number, number][] = [];
    let told: [number, string][] = [];
    let socket = (version: number | null) => ({
      send: (message: string) => void told.push([version ?? 0, message]),
      close: (code: number) => void closed.push([version ?? 0, code]),
      deserializeAttachment: () => (version === null ? null : { version }),
    });
    closeOlderThan([socket(null), socket(1), socket(2), socket(3)], 2);
    assert.deepEqual(closed, [[0, ACCESS_ENDED], [1, ACCESS_ENDED]]);
    let ended = JSON.stringify({ access: "ended" });
    assert.deepEqual(told, [[0, ended], [1, ended]]);
  });
});

describe("board room adapters", () => {
  it("never hands the room a network address", async () => {
    let calls: unknown[][] = [];
    let rooms = {
      getByName: (name: string) => ({
        async verifyPasscode(...args: unknown[]) {
          calls.push([name, ...args]);
          return "wrong";
        },
        async boardDeleted() {
          calls.push([name, "deleted"]);
        },
        async accessChanged(version: number) {
          calls.push([name, version]);
        },
      }),
    } as unknown as Parameters<typeof createBoardPasscodes>[0];
    await createBoardPasscodes(rooms, "k1").verify("board-1", "203.0.113.5", "guess", "hash");
    await createBoardEvents(rooms).accessChanged("board-1", 4);
    await createBoardEvents(rooms).deleted("board-1");
    let fingerprint = await addressFingerprint("k1", "board-1", "203.0.113.5");
    assert.ok(!fingerprint.includes("203.0.113.5"));
    assert.notEqual(fingerprint, await addressFingerprint("k1", "board-2", "203.0.113.5"));
    // Without the secret the value cannot be reproduced.
    assert.notEqual(fingerprint, await addressFingerprint("k2", "board-1", "203.0.113.5"));
    assert.deepEqual(calls, [["board-1", fingerprint, "guess", "hash"], ["board-1", 4], ["board-1", "deleted"]]);
  });
});
