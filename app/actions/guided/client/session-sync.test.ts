import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import type { ViewerPayload } from "../payload.ts";
import { refreshSession } from "./session-sync.ts";
import {
  createWorkspaceState,
  type WorkspaceContext,
} from "./workspace-state.ts";

function payload(revision: number) {
  return {
    revision,
    memberId: "m1",
    board: { id: "b1" },
    categories: [],
    state: {},
  } as unknown as ViewerPayload;
}

function setup() {
  let updates = 0;
  let props = { origin: "http://localhost", locale: "en" as const, initial: payload(3) };
  let context: WorkspaceContext = {
    state: createWorkspaceState(props),
    props,
    signal: new AbortController().signal,
    update() {
      updates += 1;
    },
    root() {
      throw new Error("no DOM in this test");
    },
  };
  return { context, updates: () => updates };
}

describe("session refresh", () => {
  it("adopts a newer revision, sending the current one as the ETag", async (t) => {
    let request = t.mock.method(globalThis, "fetch", async () => {
      return Response.json(payload(4));
    });
    let f = setup();
    await refreshSession(f.context);
    let init = request.mock.calls[0].arguments[1] as RequestInit;
    assert.equal(
      new Headers(init.headers).get("If-None-Match"),
      '"guided:b1:m1:3"',
    );
    assert.equal(f.context.state.data.revision, 4);
    assert.equal(f.updates(), 1);
  });

  it("does nothing when the session is unchanged", async (t) => {
    t.mock.method(globalThis, "fetch", async () => {
      return new Response(null, { status: 304 });
    });
    let f = setup();
    await refreshSession(f.context);
    assert.equal(f.updates(), 0);
  });

  it("clears the interrupted notice once the server answers again", async (t) => {
    let online = false;
    t.mock.method(globalThis, "fetch", async () => {
      if (!online) {
        throw new TypeError("offline");
      }
      return new Response(null, { status: 304 });
    });
    let f = setup();
    await refreshSession(f.context);
    assert.ok(f.context.state.status);
    online = true;
    await refreshSession(f.context);
    assert.equal(f.context.state.status, "");
  });

  it("keeps the current data while a command is pending", async (t) => {
    t.mock.method(globalThis, "fetch", async () => {
      return Response.json(payload(4));
    });
    let f = setup();
    f.context.state.pending = true;
    await refreshSession(f.context);
    assert.equal(f.context.state.data.revision, 3);
  });

  it("asks a removed viewer to join again", async (t) => {
    t.mock.method(globalThis, "fetch", async () => {
      return new Response(null, {
        status: 403,
        headers: { "X-Access-Reason": "not_member" },
      });
    });
    let f = setup();
    await refreshSession(f.context);
    assert.equal(f.context.state.needsJoin, true);
  });

  it("leaves for the board address when the board no longer exists", async (t) => {
    t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 404 }));
    let visited: string[] = [];
    Object.defineProperty(globalThis, "location", {
      configurable: true,
      value: { assign: (url: string) => visited.push(url) },
    });
    try {
      await refreshSession(setup().context);
    } finally {
      Reflect.deleteProperty(globalThis, "location");
    }
    assert.deepEqual(visited, ["/boards/b1"]);
  });
});
