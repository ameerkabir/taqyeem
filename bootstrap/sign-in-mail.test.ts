import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { createCloudflareSignInMail, type EmailBinding } from "./sign-in-mail.ts";
import { emailSignInFrom } from "../server.ts";

function capture() {
  let messages: Parameters<EmailBinding["send"]>[0][] = [];
  let binding: EmailBinding = {
    async send(message) {
      messages.push(message);
      return { messageId: "m1" };
    },
  };
  return { messages, binding };
}

const link = "https://qulrayak.com/sign-in/link?token=abc&x=<b>";

describe("sign-in email through Cloudflare Email Service", () => {
  it("sends the code and link in the reader's language", async () => {
    let { messages, binding } = capture();
    let mail = createCloudflareSignInMail(binding, "sign-in@qulrayak.com");
    await mail.send({ to: "a@example.com", link, code: "123456", locale: "en" });
    await mail.send({ to: "b@example.com", link, code: "654321", locale: "ar" });
    let [en, ar] = messages;
    assert.deepEqual(en.from, { name: "Qul Rayak", email: "sign-in@qulrayak.com" });
    assert.equal(en.to, "a@example.com");
    assert.ok(en.subject.includes("123456"));
    assert.ok(en.text.includes("123456") && en.text.includes(link));
    assert.ok(en.html.includes('lang="en" dir="ltr"'));
    // The link is escaped in HTML, never raw markup.
    assert.ok(!en.html.includes("<b>"));
    assert.ok(en.html.includes('href="https://qulrayak.com/sign-in/link?token=abc&#38;x=&#60;b&#62;"'));
    assert.ok(ar.subject.includes("654321") && ar.subject.includes("قول رايك"));
    assert.ok(ar.html.includes('lang="ar" dir="rtl"'));
  });

  it("is on with the binding, logs in development, and is off in production without it", () => {
    let { binding } = capture();
    let base = { SESSION_SECRET: "s", APP_URL: "https://qulrayak.com" };
    assert.ok(emailSignInFrom({ ...base, APP_ENV: "production", EMAIL: binding, EMAIL_FROM: "x@qulrayak.com" }));
    assert.ok(emailSignInFrom({ ...base, APP_ENV: "development" }));
    assert.equal(emailSignInFrom({ ...base, APP_ENV: "production" }), null);
    assert.equal(emailSignInFrom({ SESSION_SECRET: "s", APP_ENV: "development" }), null);
  });
});
