// Closes a realistic two-member meeting on the LOCAL Worker, then prints its Summary to
// A4 PDF in English and Arabic through Chromium's print pipeline. Inspect the PDFs (for
// example with pdftotext -layout and pdftoppm); this script only checks what it can read
// from the printed page. It is not physical print approval.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { revealPreferences } from "./preferences-menu.mjs";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE ?? "playwright"
);
const base = process.env.BROWSER_BASE_URL ?? "http://127.0.0.1:5173";
assert.match(base, /^http:\/\/(127\.0\.0\.1|localhost):\d+$/);
const out = process.env.BROWSER_OUTPUT ?? "/tmp/taqyeem-summary-print";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  headless: true,
  ...(process.env.BROWSER_EXECUTABLE
    ? { executablePath: process.env.BROWSER_EXECUTABLE }
    : {}),
});
const ownerCtx = await browser.newContext({ locale: "en-GB", viewport: { width: 1280, height: 800 } });
const memberCtx = await browser.newContext({ locale: "en-GB", viewport: { width: 390, height: 844 } });
const owner = await ownerCtx.newPage(), member = await memberCtx.newPage();
const created = await owner.request.post(base + "/boards/new", { maxRedirects: 0, form: { title: "Q4 release retrospective — مراجعة الإصدار", organiserDisplayName: "Ameen (facilitator)" } });
assert.equal(created.status(), 303);
const path = created.headers().location;
const read = async (c = owner) => (await c.request.get(base + path + "/session")).json();
async function api(kind, fields = {}, c = owner) {
  const v = await read(c);
  const r = await c.request.post(base + path + "/commands", { headers: { Accept: "application/json" }, form: { id: crypto.randomUUID(), revision: String(v.revision), kind, ...fields } });
  assert.equal(r.status(), 200, kind + " " + (await r.text()));
}
await api("configure", { choice: "classic" });
assert.equal((await member.request.post(base + path + "/join", { maxRedirects: 0, form: { displayName: "Sara" } })).status(), 303);
const cats = (await read()).categories;
const long = "The release checklist was long but complete; ".repeat(9).trim().slice(0, 480);
const notes = [
  [owner, 0, "Pair reviews caught two regressions before release", false],
  [member, 0, "التواصل بين الفريقين كان ممتازاً خلال الأسبوع الأخير", false],
  [member, 0, long, false],
  [owner, 1, "Staging was down for two days and nobody owned it", false],
  [member, 1, "الاجتماعات كانت طويلة جداً — meetings ran over every day", true],
  [member, 1, "Unbroken: " + "x".repeat(120), true],
  [owner, 2, "Rotate an on-call owner for staging", false],
  [member, 2, "نقترح تقليل مدة الاجتماع اليومي إلى ١٥ دقيقة", false],
  [owner, 3, "Thanks to Sara for the migration scripts", false],
];
for (const [c, cat, text, anon] of notes) {
  const r = await c.request.post(base + path + "/new", { maxRedirects: 0, form: { submissionId: crypto.randomUUID(), text, categoryId: cats[cat].id, isAnonymous: String(anon) } });
  assert.equal(r.status(), 303, text);
}
let s = await read();
const byText = (t) => s.cards.find((c) => c.body.startsWith(t)).id;
await api("advance"); // Group
// A theme takes repeated notes fields, so it is sent as an encoded body.
{
  const v = await read();
  const form = new URLSearchParams({ id: crypto.randomUUID(), revision: String(v.revision), kind: "theme", title: "Meetings and focus — الاجتماعات" });
  form.append("notes", byText("الاجتماعات كانت")); form.append("notes", byText("نقترح تقليل"));
  const r = await owner.request.post(base + path + "/commands", { headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" }, data: form.toString() });
  assert.equal(r.status(), 200, await r.text());
}
await api("advance"); // Vote
s = await read();
const theme = s.state.themes[0].id;
const staging = byText("Staging was down");
for (const [c, topic] of [[owner, theme], [owner, staging], [member, theme], [member, byText("Pair reviews")]]) {
  await api("vote", { topic, ballot: String((await read(c)).state.ballot), value: "true" }, c);
}
await api("ballot", { ballot: String((await read()).state.ballot), value: "false" });
await api("advance"); // Discuss
await api("decision", { topic: theme, text: "Cap the daily stand-up at 15 minutes — نلتزم بخمس عشرة دقيقة" });
await api("outcome", { topic: theme, value: "discussed" });
await api("propose", { topic: theme, text: "Introduce a 15-minute timer for stand-ups", owner: s.memberId, due: "2027-01-15" });
await api("outcome", { topic: staging, value: "discussed" });
await api("propose", { topic: staging, text: "Assign a weekly staging owner — تعيين مسؤول أسبوعي", owner: (await read(member)).memberId, due: "2027-01-08" });
await api("decision", { topic: byText("Pair reviews"), text: "No action: keep doing pair reviews." });
await api("outcome", { topic: byText("Pair reviews"), value: "skipped" });
await api("propose", { topic: staging, text: "Write a staging runbook in Arabic and English" }, member); // suggestion stays unresolved
await api("advance"); // Actions
await api("propose", { text: "Share this summary with the executive office", owner: s.memberId });
await api("advance"); // Summary (closes)
const final = await read();
assert.equal(final.state.stage, "summary");
assert.equal(final.state.closure.proposals.length, 4);
const results = [];
for (const [lang, ctx] of [["en", ownerCtx], ["ar", null]]) {
  const c = ctx ?? await browser.newContext({ locale: "ar", viewport: { width: 1280, height: 800 }, storageState: await ownerCtx.storageState() });
  const p = await c.newPage();
  await p.goto(base + path);
  if (lang === "ar") { await revealPreferences(p); await p.locator("button[name=locale][value=ar]").click(); await p.waitForFunction(() => document.documentElement.dir === "rtl"); }
  await p.waitForLoadState("networkidle");
  assert.equal(await p.locator("html").getAttribute("dir"), lang === "ar" ? "rtl" : "ltr");
  await p.emulateMedia({ media: "print" });
  await p.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
  // What the printed page shows: every note, the unresolved suggestion, anonymity,
  // and none of the live or facilitator-only controls.
  const printed = await p.evaluate(() => document.body.innerText);
  for (const [, , text] of notes) {
    assert.ok(printed.includes(text.slice(0, 40)), `${lang}: printed note ${text.slice(0, 20)}`);
  }
  assert.ok(printed.includes("Write a staging runbook"), `${lang}: unresolved suggestion printed`);
  for (const hidden of [".board-heading .board-admin", ".board-heading .connection", ".record-tools", ".app-shell"]) {
    for (const node of await p.locator(hidden).all()) {
      assert.equal(await node.isVisible(), false, `${lang}: ${hidden} hidden in print`);
    }
  }
  const pdf = `${out}/summary-${lang}.pdf`;
  await p.pdf({ path: pdf, format: "A4", printBackground: true, preferCSSPageSize: true });
  await p.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  results.push(pdf);
}
await browser.close();
console.log(JSON.stringify({ board: base + path, pdfs: results }, null, 2));
