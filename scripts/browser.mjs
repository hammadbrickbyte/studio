import { chromium } from "playwright";
import assert from "node:assert/strict";
import { create } from "../server/index.js";
import { createServer } from "node:http";
import { once } from "node:events";
const admin = createServer().listen(0, "127.0.0.1");
await once(admin, "listening");
const base = "http://127.0.0.1:" + admin.address().port;
const { app, site, s } = create({ BASE_URL: base, MEMORY: true });
admin.on("request", app);
site.server.listen(0, "127.0.0.1");
await once(site.server, "listening");
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const tab = await browser.newPage({
  viewport: { width: 1440, height: 900 },
  reducedMotion: "reduce",
});
const errors = [];
tab.on("pageerror", (e) => {
  errors.push(e.message);
  console.log(e.message);
});
tab.on("console", (m) => {
  if (m.type() === "error") {
    console.log(m.text().slice(0, 170));
    errors.push(m.text());
  }
});
tab.setDefaultTimeout(6000);
const go = async (route, selector) => {
  await tab.goto(base + "/#" + route);
  await tab.locator(selector).first().waitFor();
  await tab.evaluate(() => document.fonts.ready);
  await tab.waitForTimeout(100);
  const overflow = await tab.evaluate(
    () => document.documentElement.scrollWidth - innerWidth,
  );
  assert.equal(
    overflow,
    0,
    route + " at " + tab.viewportSize().width + " overflows " + overflow,
  );
};
const shot = async (name) => {
  if (process.env.CAPTURE)
    await tab.screenshot({
      path: "docs/screens/" + name + ".jpg",
      quality: 85,
    });
};
const click = (label) =>
  tab.getByRole("button", { name: label, exact: true }).first().click();
try {
  for (const width of [1440, 1280, 1024, 768, 390, 360]) {
    await tab.setViewportSize({ width, height: width < 740 ? 844 : 900 });
    await go("overview", ".ring");
    if (width === 1440) await shot("overview");
    if (width === 390) {
      await click("Toggle navigation");
      await shot("navigation");
      await tab.keyboard.press("Escape");
      assert.equal(await tab.locator(".sidebar").isVisible(), false);
    }
    await go("pages", ".routeRow");
    if (width === 1440) await shot("pages");
    await go("page?path=%2Fabout", ".inspector");
    if (width === 1440 || width === 390) {
      await shot(width === 1440 ? "editor" : "phone");
      await click("Preview");
      await tab.frameLocator("iframe").locator("main h1").first().waitFor();
      await tab.waitForTimeout(350);
      if (width === 1440) await shot("preview");
      await click("Close");
    }
    console.log(width, "passed");
  }
  await tab.setViewportSize({ width: 1280, height: 900 });
  await tab.getByLabel("Block 1", { exact: true }).fill("Updated heading");
  await tab.keyboard.press("Control+s");
  await tab
    .getByText("Page draft saved", { exact: false })
    .or(tab.getByText("Draft saved", { exact: true }))
    .first()
    .waitFor();
  await tab.reload();
  await tab.locator(".inspector").waitFor();
  assert.equal(
    await tab.getByLabel("Block 1", { exact: true }).inputValue(),
    "Updated heading",
  );
  await click("Publish");
  await click("Publish now");
  await tab.getByText("Website response verified").waitFor();
  assert.match(
    await (
      await fetch("http://127.0.0.1:" + site.server.address().port + "/about")
    ).text(),
    /Updated heading/,
  );
  for (const route of [
    "editor?id=1",
    "reports",
    "sync",
    "clarity",
    "mcp",
    "integrations",
    "campaigns",
    "audience",
    "activity",
    "automations",
    "templates",
    "new",
  ])
    await go(route, "main h1");
  await go("new", "main h2");
  await tab.getByRole("combobox", { name: "Language" }).selectOption("fr");
  await tab
    .getByLabel("Page title", { exact: true })
    .fill("Équipe & stratégie");
  await click("Continue to editor");
  await tab.locator(".tiptap").fill("Un aperçu local.");
  await click("Save draft");
  await tab.waitForURL(/#page\?path=%2Ffr%2Fequipe-strategie/);
  await tab.locator(".inspector").waitFor();
  assert.equal(await tab.locator(".tiptap").innerText(), "Un aperçu local.");
  await click("SEO");
  await click("Check SEO & links");
  await tab.getByText(/JSON-LD · WebPage/).waitFor();
  await click("Content");
  await click("Archive");
  await click("Confirm");
  await tab.getByRole("button", { name: "Restore page" }).waitFor();
  await go("editor?id=new", ".tiptap");
  await tab.getByLabel("Draft title").fill("Reusable email");
  await tab.locator(".tiptap").fill("Email text for testing.");
  await click("Save draft");
  await tab.waitForURL(/#editor\?id=\d+$/);
  await tab.getByText("Use in campaign").click();
  await tab.getByLabel("Subject", { exact: true }).fill("Inbox test");
  const date = new Date(Date.now() + 3600000);
  await tab
    .locator('[type="datetime-local"]')
    .fill(
      new Date(+date - date.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16),
    );
  await click("Review audience");
  await click("Schedule test");
  await tab.getByText("Inbox test", { exact: true }).waitFor();
  await click("Pause");
  await click("Resume");
  await click("Cancel");
  await click("Confirm");
  await tab.getByText("Cancelled", { exact: true }).waitFor();
  await go("sync", "main h1");
  await tab.setViewportSize({ width: 360, height: 800 });
  for (const route of [
    "sync",
    "editor?id=1",
    "reports",
    "clarity",
    "mcp",
    "integrations",
    "campaigns",
    "audience",
    "activity",
    "automations",
    "templates",
    "new",
  ])
    await go(route, "main h1");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  admin.close();
  site.server.close();
  s.db.close();
}
