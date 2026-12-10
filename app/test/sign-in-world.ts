// A world with email sign-in: browsers that keep their cookies, and the emails "sent".
import * as assert from "remix/assert";
import { sql } from "remix/data-table";
import { createAppRouter } from "../router.ts";
import { testDatabase } from "./dependencies.ts";
import type { SignInMessage } from "../middleware/dependencies.ts";

const origin = "http://localhost";

function cookieOf(response: Response) {
  return response.headers.getSetCookie().find((c) => c.startsWith("taqyeem_session="))?.split(";")[0];
}

export async function world(options: { enabled?: boolean; failSend?: boolean } = {}) {
  let db = await testDatabase();
  let sent: SignInMessage[] = [];
  let emailSignIn =
    options.enabled === false
      ? null
      : {
          appUrl: "https://qulrayak.example",
          codeSecrets: ["test-only-code-secret"] as [string],
          mail: {
            async send(message: SignInMessage) {
              if (options.failSend) {
                throw new Error("provider down");
              }
              sent.push(message);
            },
          },
        };
  /** One browser: keeps its session cookie between requests. */
  function browser() {
    let cookie = "";
    async function call(path: string, fields?: Record<string, string>, host = "localhost") {
      let headers = new Headers({ "Accept-Language": "en" });
      if (cookie) {
        headers.set("Cookie", cookie);
      }
      if (fields) {
        headers.set("Origin", `http://${host}`);
      }
      let response = await createAppRouter({
        sessionSecret: "test-only-session-secret",
        db,
        config: { appEnv: "test" },
        waitUntil() {},
        emailSignIn,
      }).fetch(
        new Request(`http://${host}${path}`, {
          method: fields ? "POST" : "GET",
          headers,
          body: fields ? new URLSearchParams(fields) : undefined,
        }),
      );
      cookie = cookieOf(response) ?? cookie;
      return response;
    }
    async function ask(email: string, extra: Record<string, string> = {}) {
      return call("/sign-in", { email, ...extra });
    }
    async function signInWithCode(email: string) {
      await ask(email);
      return call("/sign-in/code", { code: sent.at(-1)!.code });
    }
    async function signInWithLink(email: string) {
      await ask(email);
      return call("/sign-in/link", { token: new URL(sent.at(-1)!.link).searchParams.get("token")! });
    }
    return { call, ask, signInWithCode, signInWithLink };
  }
  /** As if the last email was sent long enough ago to send another. */
  let waitForResend = () => db.exec(sql`UPDATE email_auth_entries SET created_at = created_at - 120`);
  return { db, sent, browser, waitForResend };
}

export async function createBoard(b: { call(path: string, fields?: Record<string, string>): Promise<Response> }, title: string) {
  let created = await b.call("/boards/new", { title, organiserDisplayName: "Sam" });
  assert.equal(created.status, 303);
  return created.headers.get("Location")!;
}

