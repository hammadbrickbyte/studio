import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createStore, token } from "../server/store.js";
import { pageService } from "../server/pages.js";
import { exportCopy, importCopy } from "../scripts/transfer.mjs";
test("Reviewed demo transfer creates private drafts once without audiences or releases", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "transfer-"));
  t.after(() => rmSync(dir, { recursive: true }));
  const demo = createStore({ STUDIO_DATA: dir }),
    site = pageService(demo),
    path = "/fr/new-page";
  const page = site.save({
    ...site.read(path),
    title: "Éditorial",
    html: "<p>Une idée</p>",
  });
  site.publish(path, page.version);
  demo.db.close();
  const env = {
    ADMIN_PASSWORD: token(),
    APP_SECRET: token(),
    STUDIO_DATA: dir,
  };
  const file = join(dir, "review.json");
  exportCopy(dir, "page", path, file);
  assert.doesNotMatch(
    readFileSync(file, "utf8"),
    /contacts|unsubscribe|releases|example.com/,
  );
  importCopy(env, file);
  assert.throws(() => importCopy(env, file), /revisions/);
  const target = createStore(env);
  t.after(() => target.db.close());
  const copy = pageService(target).read(path);
  assert.equal(copy.title, page.title);
  assert.equal(copy.live, undefined);
  assert.equal(target.one("SELECT count(*) n FROM contacts").n, 0);
});
