import { DurableObject } from "cloudflare:workers";
import { HEARTBEAT_PING, HEARTBEAT_PONG, LIVE_VERSION_HEADER } from "../app/data/access.ts";
import { createAttemptGuard } from "../app/models/passcodes/attempts.ts";
import { hashPasscode } from "../app/models/passcodes/hash.ts";
import { createSqlAttemptStore } from "./attempt-store.ts";
import { closeOlderThan } from "./room-access.ts";

const MINIMUM_VERSION = "minimumPasscodeVersion";

// One per board: its live sockets, and the passcode work that needs a single place to count.
export class BoardRoom extends DurableObject {
  private attempts = createSqlAttemptStore(this.ctx.storage.sql);
  private check = createAttemptGuard(this.attempts);

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Answered by the runtime without waking the object, so heartbeats cost no wake-ups.
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(HEARTBEAT_PING, HEARTBEAT_PONG));
  }

  async fetch(request: Request): Promise<Response> {
    let version = Number(request.headers.get(LIVE_VERSION_HEADER) ?? 0);
    // A socket allowed just before a passcode change must not arrive after it.
    if (version < ((await this.ctx.storage.get<number>(MINIMUM_VERSION)) ?? 0)) {
      return new Response(null, { status: 403 });
    }
    let pair = new WebSocketPair();
    let [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server); // hibernatable, unlike server.accept()
    server.serializeAttachment({ version });
    return new Response(null, { status: 101, webSocket: client });
  }

  async boardChanged(boardId: string, revision: number): Promise<void> {
    for (let socket of this.ctx.getWebSockets()) {
      if (socket.readyState !== 1 /* open */) {
        continue;
      }
      try {
        socket.send(JSON.stringify({ revision }));
      } catch (error) {
        console.error(error);
      }
    }
  }

  async accessChanged(version: number): Promise<void> {
    let current = (await this.ctx.storage.get<number>(MINIMUM_VERSION)) ?? 0;
    if (version > current) {
      await this.ctx.storage.put(MINIMUM_VERSION, version);
    }
    closeOlderThan(this.ctx.getWebSockets(), version);
  }

  async boardDeleted(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    // The one thing kept: no socket authorised before the deletion may arrive after it.
    await this.ctx.storage.put(MINIMUM_VERSION, Number.MAX_SAFE_INTEGER);
    closeOlderThan(this.ctx.getWebSockets(), Number.MAX_SAFE_INTEGER);
  }

  // Hashing runs here because a Durable Object's CPU allowance is far larger than a request's.
  hashPasscode(passcode: string): Promise<string> {
    return hashPasscode(passcode);
  }

  async verifyPasscode(address: string, passcode: string, hash: string) {
    let result = await this.check(address, passcode, hash);
    if (result === "wrong") {
      await this.scheduleCleanup();
    }
    return result;
  }

  async alarm(): Promise<void> {
    await this.scheduleCleanup();
  }

  // Failures are removed once they can no longer count, even if nobody tries again.
  private async scheduleCleanup(): Promise<void> {
    let next = this.attempts.purge(Date.now());
    if (next !== null && (await this.ctx.storage.getAlarm()) === null) {
      await this.ctx.storage.setAlarm(next);
    }
  }
}
