import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import {
  backoffDelay,
  heartbeatEveryMs,
  heartbeatTimeoutMs,
  startHeartbeat,
  startLiveUpdates,
  type LiveStatus,
} from "./live-updates.ts";

class FakeSocket extends EventTarget {
  closed = false;
  sent: string[] = [];
  close() {
    this.closed = true;
  }
  send(data: string) {
    this.sent.push(data);
  }
}

function setup() {
  let sockets: FakeSocket[] = [];
  let controller = new AbortController();
  let revisions: number[] = [];
  let reconnects = 0;
  let statuses: LiveStatus[] = [];
  let reconnectNow = startLiveUpdates({
    signal: controller.signal,
    url: "ws://localhost/boards/abc/live",
    onRevision(revision) {
      revisions.push(revision);
    },
    onReconnect() {
      reconnects += 1;
    },
    onStatus(status) {
      statuses.push(status);
    },
    createSocket() {
      let socket = new FakeSocket();
      sockets.push(socket);
      return socket as unknown as WebSocket;
    },
  });
  let latest = () => sockets[sockets.length - 1];
  let emit = (type: "open" | "close") => {
    latest().dispatchEvent(new Event(type));
  };
  let send = (data: string) => {
    latest().dispatchEvent(new MessageEvent("message", { data }));
  };
  return { reconnectNow, sockets, latest, controller, revisions, statuses, reconnects: () => reconnects, emit, send };
}

describe("backoffDelay", () => {
  it("doubles from 1 second up to 30 seconds", () => {
    assert.deepEqual(
      [0, 1, 2, 3, 4, 5, 6, 20].map(backoffDelay),
      [1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000, 30_000],
    );
  });
});

describe("heartbeat", () => {
  it("pings, waits for an answer, and reports a silent socket once", (t) => {
    let timers = t.useFakeTimers();
    let sent: string[] = [];
    let dead = 0;
    let heartbeat = startHeartbeat({ send: (data) => sent.push(String(data)) }, () => dead++);
    timers.advance(heartbeatEveryMs);
    assert.deepEqual(sent, ["ping"]);
    heartbeat.alive();
    timers.advance(heartbeatEveryMs);
    assert.equal(sent.length, 2);
    timers.advance(heartbeatTimeoutMs);
    assert.equal(dead, 1);
    heartbeat.stop();
    timers.advance(heartbeatEveryMs * 3);
    assert.equal(dead, 1);
  });

  it("counts a failed send as dead", (t) => {
    let timers = t.useFakeTimers();
    let dead = 0;
    let heartbeat = startHeartbeat(
      {
        send() {
          throw new Error("closed");
        },
      },
      () => dead++,
    );
    timers.advance(heartbeatEveryMs);
    assert.equal(dead, 1);
    heartbeat.stop();
  });
});

describe("live updates", () => {
  it("reports that access ended", () => {
    let ended = 0;
    let socket = new EventTarget() as WebSocket;
    socket.close = () => {};
    let controller = new AbortController();
    startLiveUpdates({
      signal: controller.signal,
      url: "wss://example.test/live",
      onRevision() {},
      onReconnect() {},
      onAccessEnded: () => ended++,
      createSocket: () => socket,
    });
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

  it("reports connected and reconnecting as the socket opens and drops", (t) => {
    let timers = t.useFakeTimers();
    let f = setup();
    f.emit("open");
    f.emit("close");
    timers.advance(1_000);
    f.emit("open");
    assert.deepEqual(f.statuses, ["connected", "reconnecting", "connected"]);
  });

  it("keeps a socket that answers the heartbeat", (t) => {
    let timers = t.useFakeTimers();
    let f = setup();
    f.emit("open");
    timers.advance(heartbeatEveryMs);
    for (let round = 0; round < 3; round++) {
      assert.equal(f.latest().sent.at(-1), "ping");
      timers.advance(heartbeatTimeoutMs - 1);
      f.send("pong");
      timers.advance(heartbeatEveryMs - heartbeatTimeoutMs + 1);
    }
    assert.equal(f.sockets.length, 1);
    assert.equal(f.latest().closed, false);
    // Three answered, and the fourth just sent.
    assert.equal(f.latest().sent.length, 4);
    assert.deepEqual(f.revisions, []);
  });

  it("replaces a socket that looks open but stopped answering", (t) => {
    let timers = t.useFakeTimers();
    let f = setup();
    f.emit("open");
    timers.advance(heartbeatEveryMs + heartbeatTimeoutMs - 1);
    assert.equal(f.sockets.length, 1);
    timers.advance(1);
    let dead = f.sockets[0];
    assert.equal(dead.closed, true);
    assert.deepEqual(f.statuses, ["connected", "reconnecting"]);
    timers.advance(1_000);
    assert.equal(f.sockets.length, 2);
    // The dead socket's late close does not schedule a second retry.
    dead.dispatchEvent(new Event("close"));
    timers.advance(5_000);
    assert.equal(f.sockets.length, 2);
    f.emit("open");
    assert.equal(f.reconnects(), 1);
  });
});
