import test from "node:test";
import assert from "node:assert/strict";
import { createStore, hash } from "../server/store.js";
import { stageCatalog, tables, locales } from "../server/manifest.js";
import { align } from "../src/alignment.js";
test("Sync validates all languages before switching manifests and preserves removed bases", (t) => {
  const s = createStore({ MEMORY: true });
  t.after(() => s.db.close());
  tables(s.db);
  function fixture(slug, title) {
    return locales.map((lang) => {
      const path = (lang === "en" ? "" : "/" + lang) + "/" + slug;
      return { path, lang, title, fields: [title], digest: hash(path + title) };
    });
  }
  const a = fixture("about", "About"),
    b = fixture("work", "Work"),
    next = [...fixture("about", "About our work"), ...fixture("news", "News")];
  assert.ok(stageCatalog(s, [...a, ...b], "a"));
  assert.equal(stageCatalog(s, [...a, ...b], "a"), false);
  for (const invalid of [
    next.slice(1),
    [...a, ...a],
    next.map((r) => ({ ...r, title: "" })),
  ])
    assert.throws(() => stageCatalog(s, invalid, "bad"), /validation/);
  assert.equal(s.one("SELECT count(*) n FROM imports").n, 1);
  s.db.exec(
    "CREATE TRIGGER fail BEFORE INSERT ON manifest WHEN NEW.path='/news' BEGIN SELECT RAISE(ABORT,'interrupted'); END;",
  );
  assert.throws(() => stageCatalog(s, next, "b"), /interrupted/);
  assert.equal(s.one("SELECT count(*) n FROM imports").n, 1);
  s.db.exec("DROP TRIGGER fail");
  assert.ok(stageCatalog(s, next, "b"));
  const report = JSON.parse(
    s.one("SELECT report FROM imports ORDER BY id DESC").report,
  );
  assert.deepEqual(report.removed.sort(), b.map((r) => r.path).sort());
  assert.deepEqual(
    report.changed,
    a.map((r) => r.path),
  );
  assert.equal(report.added.length, 6);
  assert.equal(
    JSON.parse(s.one("SELECT data FROM bases WHERE digest=?", b[0].digest).data)
      .title,
    "Work",
  );
  assert.ok(stageCatalog(s, [...a, ...b], "a"));
});
test("Reorder, insertion, ambiguous siblings and deleted links keep edits distinct", () => {
  const doc = (source, fields, attributes) => ({
    source,
    fields,
    labels: fields.map(() => "p"),
    keys: fields.map((_, i) => "p-" + i),
    attributes,
    attrLabels: attributes.map(() => "Link"),
    attrKeys: attributes.map((_, i) => "a-" + i),
  });
  const old = doc("one", ["First", "Second", "Third"], ["/about", "/contact"]);
  const next = doc(
    "two",
    ["Intro", "Third", "First", "Rewritten"],
    ["/contact"],
  );
  assert.deepEqual(align(old, next, "fields"), [2, -1, 1]);
  assert.deepEqual(align(old, next, "attributes"), [-1, 0]);
  assert.deepEqual(
    align(old, doc("two", ["Third", "New", "First"], []), "fields"),
    [2, 1, 0],
  );
  assert.deepEqual(
    align(old, doc("one", ["Edited", "Other", "Third"], []), "fields"),
    [0, 1, 2],
  );
});
import { renderRich } from "../server/rich.js";
test("Rich documents survive revision restore and reject forged or deeply nested input", (t) => {
  const s = createStore({ MEMORY: true });
  t.after(() => s.db.close());
  const copy = s.save({
    title: "Édition",
    html: '<p><strong>Привет</strong> &amp; friends<a href="/pricing" onclick="alert(0)">Join</a></p><script>bad()</script>',
    rich: { content: [{ type: "script" }] },
  });
  assert.equal(renderRich(JSON.parse(copy.rich)), copy.html);
  assert.doesNotMatch(copy.html, /script|onclick|alert/);
  s.save({ ...copy, html: "<p>Next</p>" }, copy.id);
  const old = s.one("SELECT * FROM versions WHERE draft=?", copy.id);
  assert.equal(old.rich, copy.rich);
  assert.throws(
    () =>
      s.save({
        title: "Deep",
        html: "<blockquote>".repeat(50) + "text" + "</blockquote>".repeat(50),
      }),
    /nested/,
  );
  assert.throws(() =>
    renderRich({
      content: [{ type: "a", href: "javascript:alert(1)", content: [] }],
    }),
  );
});
