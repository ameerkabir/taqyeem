import * as assert from "remix/assert";
import { describe, it } from "remix/test";
import { testDatabase } from "../../test/dependencies.ts";
import { createEmailCodeProvider } from "./email-code.ts";

describe("email codes", () => {
  it("still accepts a code sent just before the secret was rotated", async () => {
    let db = await testDatabase();
    let before = createEmailCodeProvider({ db, secrets: ["old-secret"] });
    let sent = await before.prepare("sam@example.com");
    assert.ok(sent.ok);
    await sent.commit();

    let rotated = createEmailCodeProvider({ db, secrets: ["new-secret", "old-secret"] });
    assert.deepEqual(await rotated.verify("sam@example.com", sent.code), { ok: true, email: "sam@example.com" });
  });

  it("refuses that code once the previous secret is removed", async () => {
    let db = await testDatabase();
    let before = createEmailCodeProvider({ db, secrets: ["old-secret"] });
    let sent = await before.prepare("sam@example.com");
    assert.ok(sent.ok);
    await sent.commit();

    let after = createEmailCodeProvider({ db, secrets: ["new-secret"] });
    assert.deepEqual(await after.verify("sam@example.com", sent.code), { ok: false, error: "invalid_code" });
  });

  it("counts a wrong guess and keeps the code for the next try", async () => {
    let db = await testDatabase();
    let codes = createEmailCodeProvider({ db, secrets: ["s"] });
    let sent = await codes.prepare("sam@example.com");
    assert.ok(sent.ok);
    await sent.commit();
    let wrong = sent.code === "000000" ? "000001" : "000000";

    assert.deepEqual(await codes.verify("sam@example.com", wrong), { ok: false, error: "invalid_code" });
    assert.deepEqual(await codes.verify("sam@example.com", ` ${sent.code.slice(0, 3)} ${sent.code.slice(3)} `), {
      ok: true,
      email: "sam@example.com",
    });
  });
});
