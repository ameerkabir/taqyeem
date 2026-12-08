import { DurableObject } from "cloudflare:workers";

export class BoardRoom extends DurableObject {
  async fetch(): Promise<Response> {
    let pair = new WebSocketPair();
    let [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server); // hibernatable, unlike server.accept()
    return new Response(null, { status: 101, webSocket: client });
  }

  async boardChanged(boardId: string, revision: number): Promise<void> {
    for (let socket of this.ctx.getWebSockets()) {
      try {
        socket.send(JSON.stringify({ revision }));
      } catch (error) {
        console.error(error);
      }
    }
  }
}
