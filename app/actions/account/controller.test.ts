import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { sql } from "remix/data-table";
import { createBoard, world } from "../../test/sign-in-world.ts";
import type { PersonalData } from "../../models/accounts/personal-data.ts";

describe("account page (GDPR access and erasure)", () => {
  it("asks signed-out visitors to sign in first, then comes back", async () => {
    let w = await world();
    let b = w.browser();
    let response = await b.call("/account");
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("Location"), "/sign-in?returnTo=%2Faccount");
    assert.equal((await b.call("/account/delete", { confirm: "yes" })).status, 303);
    await b.ask("a@example.com", { returnTo: "/account" });
    let done = await b.call("/sign-in/code", { code: w.sent[0].code });
    assert.equal(done.headers.get("Location"), "/account");
    assert.ok((await (await b.call("/account")).text()).includes("a@example.com"));
  });

  it("exports the account, its boards, names and own notes, and nobody else's", async () => {
    let w = await world();
    let sam = w.browser();
    let path = await createBoard(sam, "Retro");
    let pat = w.browser();
    await pat.call(`${path}/join`, { displayName: "Pat" });
    await sam.signInWithCode("sam@example.com");
    let { revision } = (await (await sam.call(`${path}/session`)).json()) as { revision: number };
    let configured = await sam.call(`${path}/commands`, { id: crypto.randomUUID(), revision: String(revision), kind: "configure", choice: "classic" });
    assert.equal(configured.status, 303);
    let [category] = (await w.db.exec(sql`SELECT id FROM categories LIMIT 1`)).rows as { id: string }[];
    let note = (b: typeof sam, text: string, anonymous: boolean) =>
      b.call(`${path}/new`, { submissionId: crypto.randomUUID(), text, categoryId: category.id, isAnonymous: String(anonymous) });
    assert.equal((await note(sam, "Sam's own note", true)).status, 303);
    assert.equal((await note(pat, "Pat's note", false)).status, 303);

    let response = await sam.call("/account/export");
    assert.equal(response.headers.get("Content-Type"), "application/json; charset=utf-8");
    assert.match(response.headers.get("Content-Disposition") ?? "", /attachment/);
    let data = (await response.json()) as PersonalData;
    assert.equal(data.account?.email, "sam@example.com");
    assert.equal(data.boards.length, 1);
    assert.equal(data.boards[0].displayName, "Sam");
    assert.equal(data.boards[0].role, "organiser");
    assert.equal(data.boards[0].linkedToAccount, true);
    assert.deepEqual(data.boards[0].notes.map((n) => [n.text, n.postedWithoutName]), [["Sam's own note", true]]);
    assert.ok(!JSON.stringify(data).includes("Pat"));

    // Signed out, it still covers this browser's boards.
    let patData = (await (await pat.call("/account/export")).json()) as PersonalData;
    assert.equal(patData.account, null);
    assert.equal(patData.boards[0].displayName, "Pat");
  });

  it("deletes the account only when confirmed, everywhere, and keeps the boards", async () => {
    let w = await world();
    let laptop = w.browser();
    let path = await createBoard(laptop, "Retro");
    await laptop.signInWithCode("sam@example.com");
    let phone = w.browser();
    await w.waitForResend();
    await phone.signInWithCode("sam@example.com");

    assert.equal((await laptop.call("/account/delete", {})).status, 400);
    let deleted = await laptop.call("/account/delete", { confirm: "yes" });
    assert.equal(deleted.status, 200);
    assert.ok((await deleted.text()).includes("Account deleted"));

    assert.equal((await w.db.exec(sql`SELECT * FROM accounts`)).rows?.length, 0);
    assert.equal((await w.db.exec(sql`SELECT * FROM email_auth_entries`)).rows?.length, 0);
    assert.equal((await w.db.exec(sql`SELECT * FROM members WHERE account_id IS NOT NULL`)).rows?.length, 0);
    // Signed out on the other device too; the board itself is untouched.
    assert.equal((await phone.call("/account")).status, 303);
    assert.ok(!(await (await phone.call("/boards")).text()).includes("sam@example.com"));
    assert.equal((await laptop.call(path)).status, 200);
  });

  it("drops expired sign-in codes and links when new ones are stored", async () => {
    let w = await world();
    let b = w.browser();
    await b.ask("old@example.com");
    await w.db.exec(sql`UPDATE email_auth_entries SET expires_at = unixepoch() - 1, created_at = created_at - 3600`);
    await b.ask("new@example.com");
    let emails = ((await w.db.exec(sql`SELECT DISTINCT email FROM email_auth_entries`)).rows as { email: string }[]).map((r) => r.email);
    assert.deepEqual(emails, ["new@example.com"]);
  });

  it("describes accounts on the privacy page", async () => {
    let w = await world();
    let page = await (await w.browser().call("/privacy")).text();
    assert.ok(page.includes("If you sign in"));
    assert.ok(page.includes("Cloudflare Email Service"));
    assert.ok(!page.includes("has no accounts"));
  });
});
