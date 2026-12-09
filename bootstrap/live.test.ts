import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { connectLive } from "./live.ts";

function setup() {
  let names: string[] = [];
  let rooms = {
    getByName(name: string) {
      names.push(name);
      return {
        async fetch() {
          return new Response("forwarded");
        },
      };
    },
  } as unknown as Parameters<typeof connectLive>[1];
  return { names, rooms };
}

function upgrade(url: string, origin = new URL(url).origin) {
  return new Request(url, { headers: { Upgrade: "websocket", Origin: origin } });
}

async function allow() {
  return new Response(null, {
    status: 204,
    headers: { "X-Live-Board": "abc", "X-Live-Passcode-Version": "3" },
  });
}

async function deny() {
  return new Response(null, { status: 403 });
}

const live = "https://example.com/boards/abc/live";

describe("live socket entry", () => {
  it("forwards a permitted upgrade to that board's room", async () => {
    let { names, rooms } = setup();
    let response = await connectLive(upgrade(live), rooms, allow);
    assert.equal(await response?.text(), "forwarded");
    assert.deepEqual(names, ["abc"]);
  });

  it("leaves other paths to the router", () => {
    let { rooms } = setup();
    let other = new Request("https://example.com/boards/abc");
    assert.equal(connectLive(other, rooms, allow), null);
  });

  it("refuses plain requests, foreign origins and non-members", async () => {
    let { names, rooms } = setup();
    let plain = await connectLive(new Request(live), rooms, allow);
    let foreign = await connectLive(upgrade(live, "https://evil.test"), rooms, allow);
    let stranger = await connectLive(upgrade(live), rooms, deny);
    assert.deepEqual([plain?.status, foreign?.status, stranger?.status], [426, 403, 403]);
    assert.deepEqual(names, []);
  });

  it("names the room after the loaded board, and sends its own version, not the client's", async () => {
    let names: string[] = [];
    let versions: (string | null)[] = [];
    let rooms = {
      getByName(name: string) {
        names.push(name);
        return {
          async fetch(request: Request) {
            versions.push(request.headers.get("X-Live-Passcode-Version"));
            return new Response("forwarded");
          },
        };
      },
    } as unknown as Parameters<typeof connectLive>[1];
    // An escaped spelling of the same id must not reach a different room.
    let request = upgrade("https://example.com/boards/%61bc/live");
    request.headers.set("X-Live-Passcode-Version", "999");
    request.headers.set("X-Live-Board", "someone-else");
    await connectLive(request, rooms, allow);
    assert.deepEqual(names, ["abc"]);
    assert.deepEqual(versions, ["3"]);
  });

  it("refuses when permission does not say which board it is for", async () => {
    let { names, rooms } = setup();
    let response = await connectLive(upgrade(live), rooms, async () => new Response(null, { status: 204 }));
    assert.equal(response?.status, 403);
    assert.deepEqual(names, []);
  });
});
