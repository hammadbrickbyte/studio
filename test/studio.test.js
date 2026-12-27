import test from "node:test";
import assert from "node:assert/strict";
import { create } from "../server/index.js";
import { pages } from "../.site/src/pages.mjs";

test("Aurelium routes, draft isolation, revision conflict, publish and rollback", async (t) => {
  const { site, s } = create({ MEMORY: true });
  const host = site.server.listen(0, "127.0.0.1");
  await new Promise((resolve) => host.once("listening", resolve));
  t.after(() => {
    host.close();
    s.db.close();
  });
  const get = (path) => fetch("http://127.0.0.1:" + host.address().port + path);
  assert.equal(site.list().length, Object.keys(pages).length);
  assert.equal(new Set(site.list().map((p) => p.lang)).size, 6);
  const page = site.read("/");
  page.fields[1] = "Studio integration check";
  const draft = site.save(page);
  assert.throws(() => site.save(page), /newer version/);
  assert.ok(!(await (await get("/")).text()).includes(page.fields[1]));
  site.publish("/", draft.version);
  assert.ok((await (await get("/")).text()).includes(page.fields[1]));
  const path = "/fr/studio-test-local";
  const edit = site.save({
    ...site.read(path),
    title: "Équipe",
    html: "<p>Bonjour</p><script>alert(1)</script>",
  });
  assert.equal((await get(path)).status, 404);
  site.publish(path, edit.version);
  const html = await (await get(path)).text();
  assert.match(html, /<p>Bonjour<\/p>/);
  assert.doesNotMatch(html, /alert\(1\)/);
  assert.ok((await (await get("/sitemap.xml")).text()).includes(path));
  s.run("DELETE FROM releases WHERE path=?", path);
  assert.equal((await get(path)).status, 404);
});
