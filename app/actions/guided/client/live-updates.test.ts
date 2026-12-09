import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { startLiveUpdates } from "./live-updates.ts";

class FakeSocket extends EventTarget {
  closed = false;
  close() {
    this.closed = true;
  }
}

function setup() {
  let sockets: FakeSocket[] = [];
  let controller = new AbortController();
  let revisions: number[] = [];
  let reconnects = 0;
  let reconnectNow = startLiveUpdates(
    controller.signal,
    "ws://localhost/boards/abc/live",
    {
      onRevision(revision) {
        revisions.push(revision);
      },
      onReconnect() {
        reconnects += 1;
      },
    },
    () => {
      let socket = new FakeSocket();
      sockets.push(socket);
      return socket as unknown as WebSocket;
    },
  );
  let latest = () => sockets[sockets.length - 1];
  let emit = (type: "open" | "close") => {
    latest().dispatchEvent(new Event(type));
  };
  let send = (data: string) => {
    latest().dispatchEvent(new MessageEvent("message", { data }));
  };
  return { reconnectNow, sockets, latest, controller, revisions, reconnects: () => reconnects, emit, send };
}

describe("live updates", () => {
  it("reports that access ended", () => {
    let ended = 0;
    let socket = new EventTarget() as WebSocket;
    socket.close = () => {};
    let controller = new AbortController();
    startLiveUpdates(
      controller.signal,
      "wss://example.test/live",
      { onRevision() {}, onReconnect() {}, onAccessEnded: () => ended++ },
      () => socket,
    );
    socket.dispatchEvent(new MessageEvent("message", { data: '{"revision":2}' }));
    socket.dispatchEvent(new MessageEvent("message", { data: '{"access":"ended"}' }));
    assert.equal(ended, 1);
    controller.abort();
  });

  it("passes on revisions and ignores anything else", () => {
    let f = setup();
    f.send('{"revision":8}');
    f.send("not json");
    f.send('{"revision":"9"}');
    assert.deepEqual(f.revisions, [8]);
  });

  it("reopens a dropped socket and reports the reconnection once", (t) => {
    let timers = t.useFakeTimers();
    let f = setup();
    f.emit("open");
    assert.equal(f.reconnects(), 0);
    f.emit("close");
    timers.advance(999);
    assert.equal(f.sockets.length, 1);
    timers.advance(1);
    assert.equal(f.sockets.length, 2);
    f.emit("open");
    assert.equal(f.reconnects(), 1);
    f.send('{"revision":9}');
    assert.deepEqual(f.revisions, [9]);
  });

  it("waits longer after each failure, up to 30 seconds, and resets once open", (t) => {
    let timers = t.useFakeTimers();
    let f = setup();
    for (let delay of [1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000]) {
      let before = f.sockets.length;
      f.emit("close");
      timers.advance(delay - 1);
      assert.equal(f.sockets.length, before);
      timers.advance(1);
      assert.equal(f.sockets.length, before + 1);
    }
    f.emit("open");
    f.emit("close");
    let before = f.sockets.length;
    timers.advance(1_000);
    assert.equal(f.sockets.length, before + 1);
  });

  it("retries at once on request, but only while a retry is waiting", (t) => {
    let timers = t.useFakeTimers();
    let f = setup();
    f.reconnectNow();
    assert.equal(f.sockets.length, 1);
    f.emit("close");
    f.reconnectNow();
    assert.equal(f.sockets.length, 2);
    timers.advance(60_000);
    assert.equal(f.sockets.length, 2);
  });

  it("closes the socket and stops retrying when the component goes away", (t) => {
    let timers = t.useFakeTimers();
    let f = setup();
    f.emit("close");
    f.controller.abort();
    timers.advance(60_000);
    assert.equal(f.sockets.length, 1);
    assert.equal(f.latest().closed, true);
    f.send('{"revision":8}');
    assert.deepEqual(f.revisions, []);
  });
});
