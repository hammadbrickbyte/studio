import { chromium } from "playwright";
import { once } from "node:events";
import assert from "node:assert/strict";
import { create } from "../server/index.js";
import { token } from "../server/store.js";
const { s, site } = create({
  MEMORY: true,
  ADMIN_PASSWORD: token(),
  APP_SECRET: token(),
  CLARITY_ENABLED: "1",
  PUBLIC_SITE: "1",
  CLARITY_PROJECT_ID: "fixture",
});
const web = site.server.listen(0, "127.0.0.1");
await once(web, "listening");
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const tab = await browser.newPage();
const base = "http://127.0.0.1:" + web.address().port;
let requests = 0;
try {
  await tab.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith(base + "/")) return route.continue();
    if (url === "https://www.clarity.ms/tag/fixture") requests++;
    return route.fulfill({ contentType: "application/javascript", body: "" });
  });
  await tab.goto(base + "/fr/about", { waitUntil: "domcontentloaded" });
  const click = (name) =>
    tab.getByRole("button", { name, exact: true }).click({ timeout: 5000 });
  assert.equal(requests, 0);
  await click("Autoriser");
  await tab.waitForTimeout(300);
  assert.equal(requests, 1);
  assert.equal(await tab.locator("form:not([data-clarity-mask])").count(), 0);
  await click("Préférences de mesure");
  await click("Refuser");
  await tab.waitForTimeout(500);
  await tab.goto(base + "/fr/contact", { waitUntil: "domcontentloaded" });
  assert.equal(requests, 1);
  console.log("Consent, withdrawal, masking and exclusion passed");
} finally {
  await browser.close();
  web.close();
  s.db.close();
}
