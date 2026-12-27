import { createServer } from "node:http";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { create } from "../server/index.js";
import { pages, render, sitemap } from "../.site/src/pages.mjs";
import { source } from "../server/pages.js";
import { once } from "node:events";
export async function launch(env) {
  const admin = createServer().listen(0, "127.0.0.1");
  await once(admin, "listening");
  const base = "http://127.0.0.1:" + admin.address().port;
  const ctx = create({ ...env, BASE_URL: base }),
    web = ctx.site.server.listen(0, "127.0.0.1"),
    bound = admin.on("request", ctx.app);
  await once(web, "listening");
  const url = (s) => "http://127.0.0.1:" + s.address().port;
  return {
    ...ctx,
    get: (p) => fetch(url(web) + p),
    api: (p, data) =>
      fetch(url(admin) + "/api/" + p, {
        headers: {
          origin: base,
          "content-type": "application/json",
        },
        method: data ? "POST" : "GET",
        body: JSON.stringify(data),
      }),
    close() {
      web.close();
      admin.close();
      ctx.s.db.close();
    },
  };
}
test("Upstream parity, staging policy and editable blocks on every route", async (t) => {
  const ctx = await launch({ MEMORY: true });
  t.after(() => ctx.close());
  const { get, site } = ctx;
  assert.equal(site.sync.refresh(), false);
  assert.equal(site.list().length, Object.keys(pages).length);
  assert.deepEqual(Object.values(site.sync.info().counts), Array(6).fill(85));
  assert.equal(await (await get("/sitemap.xml")).text(), sitemap());
  for (const path of Object.keys(pages)) {
    const p = source(path).data;
    assert.ok(p.fields.length, path);
    assert.equal(p.fields.length, new Set(p.keys).size);
    const r = await get(path);
    assert.equal(r.headers.get("x-robots-tag"), "noindex");
    assert.ok((await r.text()) === render(path), path);
  }
  assert.equal((await get("/api/pages")).status, 404);
  assert.equal((await get("/fr/unknown")).status, 404);
});
test("API isolation, schedules, optimistic writes, translations and persistence", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "studio-"));
  let ctx = await launch({ STUDIO_DATA: dir });
  t.after(() => {
    ctx.close();
    rmSync(dir, { recursive: true });
  });
  const { site, api, get } = ctx;
  for (const path of [
    "/assets/test",
    "/fr/404",
    "/fr/de/name",
    "/en/name",
    "/journal",
    "/api/login",
    "/bad--slug",
  ])
    assert.throws(() => site.save({ ...site.read(path), title: "Reserved" }));
  const path = "/ru/primer",
    title = "Привет, Équipe & друзья!",
    input = {
      ...site.read(path),
      title,
      html: "<script>alert(1)</script><p>Пример</p>",
      sections: [
        { kind: "FAQ", text: "Test?", answer: "<svg onload=alert(1)>" },
      ],
    };
  const saved = site.save(input);
  assert.throws(() => site.save(input), /newer/);
  const preview = await (await api("preview", saved)).json();
  assert.match(preview.html, /Пример/);
  assert.doesNotMatch(
    preview.html,
    /<script[^>]* src=|<svg onload|<a [^>]*href=/,
  );
  assert.equal((await get(path)).status, 404);
  assert.equal(
    (
      await api("schedule", {
        path,
        version: saved.version,
        due: Date.now() + 60000,
      })
    ).status,
    200,
  );
  ctx.s.run("UPDATE jobs SET due=0");
  await site.tick();
  assert.match(await (await get(path)).text(), /Привет/);
  assert.match(await (await get("/sitemap.xml")).text(), /ru\/primer/);
  ctx.close();
  ctx = await launch({ STUDIO_DATA: dir });
  assert.equal(ctx.site.read(path).title, title);
  assert.match(await (await ctx.get(path)).text(), /Пример/);
  const old = ctx.site.read("/about");
  old.fields[0] = "Edited heading";
  const first = ctx.site.save(old);
  const newer = ctx.site.save({ ...first, title: "New title" });
  assert.equal((await ctx.api("publish", newer)).status, 200);
  const restored = ctx.site.save(ctx.site.read("/about", first.version));
  assert.equal(restored.title, first.title);
  assert.equal(restored.history.length, 3);
  assert.equal((await ctx.api("unpublish", restored)).status, 200);
  assert.equal(await (await ctx.get("/about")).text(), render("/about"));
  const bad = ctx.site.read("/");
  bad.attributes[bad.attrLabels.indexOf("Link")] = "javascript:alert(1)";
  assert.throws(() => ctx.site.save(bad));
});
test("Translation approval, stale schedules, original snapshots, redirect review and backup restore", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "studio-"));
  const ctx = await launch({ STUDIO_DATA: dir });
  t.after(() => {
    ctx.close();
    rmSync(dir, { recursive: true });
  });
  const { s, api, site, get } = ctx;
  const { snapshot } = await import("../scripts/snapshot.mjs");
  const { DatabaseSync } = await import("node:sqlite");
  const { hash } = await import("../server/store.js");
  const original = source("/about").data;
  const { existing, fields, title, desc } = original;
  const legacy = {
    path: "/about",
    lang: "en",
    title: "Old draft",
    existing,
    fields,
    desc,
    html: "",
    source: hash(JSON.stringify({ existing, fields, title, desc })),
  };
  s.run(
    "INSERT INTO revisions(path,created,data) VALUES(?,?,?)",
    legacy.path,
    Date.now(),
    JSON.stringify(legacy),
  );
  assert.equal(site.read("/about").conflict, false);
  const fr = site.save(site.read("/fr/about"));
  assert.equal(fr.approval, "Awaiting review");
  assert.throws(() => site.publish(fr.path, fr.version), /Approve/);
  assert.equal(
    (await api("approve", { ...fr, stamp: fr.reference.stamp })).status,
    200,
  );
  site.publish(fr.path, fr.version);
  site.save({ ...site.read("/about"), title: "Later" });
  assert.equal(site.read(fr.path).approval, "Outdated");
  const draft = site.save({
    ...site.read("/old-address"),
    title: "Old address",
  });
  const schedule = await api("schedule", { ...draft, due: Date.now() + 50000 });
  assert.equal(schedule.status, 200);
  const updated = site.save({ ...draft, title: "Later edit" });
  assert.equal(updated.job.state, "Failed");
  await api("cancel", updated);
  assert.equal(
    (await api("redirect", { ...updated, target: "/missing" })).status,
    400,
  );
  assert.equal(
    (await api("redirect", { ...updated, target: "/about" })).status,
    200,
  );
  assert.equal(await (await get(draft.path)).text(), render("/about"));
  assert.throws(() => site.publish(draft.path, updated.version), /redirect/);
  await snapshot(join(dir, "demo.sqlite"), join(dir, "backup.sqlite"));
  await snapshot(join(dir, "backup.sqlite"), join(dir, "restored.sqlite"));
  const restored = new DatabaseSync(join(dir, "restored.sqlite"), {
    readOnly: true,
  });
  assert.equal(
    restored.prepare("SELECT count(*) n FROM revisions").get().n,
    s.one("SELECT count(*) n FROM revisions").n,
  );
  assert.equal(
    restored.prepare("SELECT id FROM releases WHERE path=?").get(fr.path).id,
    fr.version,
  );
  restored.close();
  await assert.rejects(
    snapshot(join(dir, "backup.sqlite"), join(dir, "restored.sqlite")),
    /EEXIST/,
  );
});
test("Only catalogued website images can be transformed and referenced", async (t) => {
  const ctx = await launch({ MEMORY: true });
  t.after(() => ctx.close());
  const [m] = await (await ctx.api("media")).json();
  const r = await ctx.get(m.compact);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "image/webp");
  const { imageSize } = await import("image-size");
  assert.ok(imageSize(new Uint8Array(await r.arrayBuffer())).width <= 800);
  assert.equal(
    (await ctx.get("/studio-media/compact/missing.webp")).status,
    404,
  );
  const input = {
    ...ctx.site.read("/images"),
    title: "Media",
    sections: [
      { kind: "Image", text: "Alt & detail", url: m.url, size: "compact" },
    ],
  };
  const saved = ctx.site.save(input);
  ctx.site.publish(input.path, saved.version);
  assert.ok((await (await ctx.get(input.path)).text()).includes(m.compact));
  assert.throws(() =>
    ctx.site.save({
      ...saved,
      sections: [{ kind: "Image", text: "Unsafe", url: "/other.svg" }],
    }),
  );
});
test("Localized edits preserve SEO, booking, private login, templates and media across all page families", async (t) => {
  const ctx = await launch({ MEMORY: true });
  t.after(() => ctx.close());
  const { site, api, get } = ctx;
  for (const lang of ["en", "fr", "de", "it", "nl", "ru"]) {
    const prefix = lang === "en" ? "" : "/" + lang;
    const slugs = [
      "",
      "/services/seo",
      "/contact",
      "/pricing",
      "/privacy",
      "/insights/seo/technical-seo-checklist",
      "/work/aussie-bucket-list",
    ];
    for (const slug of slugs) {
      const path = prefix + slug || "/";
      assert.ok(Object.hasOwn(pages, path), path);
      const doc = site.read(path),
        initial = render(path);
      const i = doc.labels.indexOf("h1");
      assert.ok(i >= 0, path);
      doc.fields[i] += " – Édition & проверка <script>stop()</script>";
      const saved = site.save(doc);
      if (saved.reference)
        assert.equal(
          (
            await api("approve", {
              path,
              version: saved.version,
              stamp: saved.reference.stamp,
            })
          ).status,
          200,
        );
      site.publish(path, saved.version);
      const html = await (await get(path)).text();
      assert.match(html, /Édition &amp; проверка &lt;script&gt;/);
      assert.doesNotMatch(html, /<script>stop/);
      assert.ok(
        html.includes(
          'rel="canonical" href="https://aureliumstudio.com' + path + '"',
        ),
      );
      assert.equal(
        html.match(/rel="alternate"/g)?.length,
        initial.match(/rel="alternate"/g)?.length,
      );
      assert.equal(
        html.match(/<form\b/g)?.length,
        initial.match(/<form\b/g)?.length,
      );
      for (const url of [
        "https://auth.aureliumstudio.com/internal/login",
        "https://cal.com/aureliumstudio/30min",
      ])
        if (initial.includes(url)) assert.ok(html.includes(url));
      JSON.parse(
        html.match(/<script type="application\/ld\+json">(.+?)<\/script>/)[1],
      );
    }
  }
  const web = "http://127.0.0.1:" + site.server.address().port;
  const part = await fetch(web + "/assets/trailer.mp4", {
    headers: { range: "bytes=0-63" },
  });
  assert.equal(part.status, 206);
  assert.equal((await part.arrayBuffer()).byteLength, 64);
  const form = await fetch(web + "/api/contact", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}",
  });
  assert.equal(form.status, 422);
  assert.equal(
    (await fetch(web + "/journal", { redirect: "manual" })).status,
    301,
  );
});
