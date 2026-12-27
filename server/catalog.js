import { pages, render } from "../.site/src/pages.mjs";
import { revision } from "./sync.js";
import { check, hash } from "./store.js";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { imageSize } from "image-size";

export const locales = ["en", "de", "fr", "it", "nl", "ru"];
export const media = readdirSync(".site/assets")
  .filter((f) => /^[\w-]+\.webp$/.test(f))
  .map((name) => {
    const file = ".site/assets/" + name;
    const { width, height } = imageSize(readFileSync(file));
    return {
      url: "/assets/" + name,
      width,
      height,
      bytes: statSync(file).size,
    };
  });
export const typeFor = (p) =>
  p.startsWith("services/")
    ? "Service"
    : p.startsWith("work/")
      ? "Case study"
      : p.startsWith("insights/")
        ? "Guide"
        : /policy|privacy|terms/.test(p)
          ? "Policy"
          : "Standard";
let cache;
export function catalog(s, source) {
  const { db, one, run, transaction } = s;
  db.exec(`CREATE TABLE IF NOT EXISTS imports(id INTEGER PRIMARY KEY, revision TEXT, created INTEGER, report TEXT);
 CREATE TABLE IF NOT EXISTS bases(digest TEXT PRIMARY KEY, data TEXT);
 CREATE TABLE IF NOT EXISTS manifest(id INTEGER REFERENCES imports(id),path TEXT,digest TEXT REFERENCES bases(digest),PRIMARY KEY(id,path));
 CREATE TABLE IF NOT EXISTS jobs(path TEXT PRIMARY KEY,version INTEGER REFERENCES revisions(id),due INTEGER,state TEXT,reason TEXT);
 CREATE INDEX IF NOT EXISTS due_jobs ON jobs(state,due);
 CREATE TABLE IF NOT EXISTS archived(path TEXT PRIMARY KEY,created INTEGER);
 CREATE TABLE IF NOT EXISTS approvals(path TEXT PRIMARY KEY,version INTEGER,reference TEXT);
 CREATE TABLE IF NOT EXISTS publications(path TEXT,version INTEGER,created INTEGER,action TEXT);`);
  const current = () => one("SELECT * FROM imports ORDER BY id DESC LIMIT 1");
  function refresh() {
    const rows = (cache ??= Object.keys(pages).map((path) => {
      const data = source(path).data;
      const html = render(path);
      return {
        ...data,
        digest: hash(html),
        assets: media.filter((m) => html.includes(m.url)).map((m) => m.url),
      };
    }));
    const counts = Object.fromEntries(
      locales.map((l) => [l, rows.filter((r) => r.lang === l).length]),
    );
    check(
      Object.values(counts).every((n) => n > 0 && n === counts.en) &&
        rows.every(
          (r) =>
            r.fields.length &&
            r.title &&
            r.path.startsWith("/") &&
            r.lang ===
              (locales.find((l) => r.path.split("/")[1] === l) || "en"),
        ),
      "Source validation failed. Keep the previous checkout.",
    );
    return transaction(() => {
      const old = current(),
        prev = new Map(
          s
            .all("SELECT path,digest FROM manifest WHERE id=?", old?.id || 0)
            .map((r) => [r.path, r.digest]),
        );
      const added = [],
        changed = [];
      for (const r of rows) {
        if (!prev.has(r.path)) added.push(r.path);
        else if (prev.get(r.path) !== r.digest) changed.push(r.path);
        prev.delete(r.path);
      }
      const removed = [...prev.keys()];
      if (
        old?.revision === revision &&
        !added.length &&
        !changed.length &&
        !removed.length
      )
        return false;
      const id = run(
        "INSERT INTO imports(revision,created,report) VALUES(?,?,?)",
        revision,
        Date.now(),
        JSON.stringify({ added, changed, removed, counts }),
      ).lastInsertRowid;
      for (const r of rows) {
        run(
          "INSERT OR IGNORE INTO bases VALUES(?,?)",
          r.digest,
          JSON.stringify(r),
        );
        run("INSERT INTO manifest VALUES(?,?,?)", id, r.path, r.digest);
      }
      s.audit("source.indexed", revision);
      return true;
    });
  }
  refresh();
  const index = new Map(cache.map((r) => [r.path, r]));
  const removed = s
    .all(
      "SELECT DISTINCT path FROM manifest EXCEPT SELECT path FROM manifest WHERE id=?",
      current().id,
    )
    .map((r) => r.path);
  return {
    index,
    removed,
    refresh,
    revision,
    info: () => {
      const { report, ...rest } = current();
      return {
        ...rest,
        ...JSON.parse(report),
        previous: one(
          "SELECT revision,created FROM imports ORDER BY id DESC LIMIT 1 OFFSET 1",
        ),
      };
    },
  };
}
