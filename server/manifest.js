import { check } from "./store.js";
export const locales = ["en", "de", "fr", "it", "nl", "ru"];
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
export function tables(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS imports(id INTEGER PRIMARY KEY, revision TEXT, created INTEGER, report TEXT);
 CREATE TABLE IF NOT EXISTS bases(digest TEXT PRIMARY KEY, data TEXT);
 CREATE TABLE IF NOT EXISTS manifest(id INTEGER REFERENCES imports(id),path TEXT,digest TEXT REFERENCES bases(digest),PRIMARY KEY(id,path));
 CREATE TABLE IF NOT EXISTS jobs(path TEXT PRIMARY KEY,version INTEGER REFERENCES revisions(id),due INTEGER,state TEXT,reason TEXT);
 CREATE INDEX IF NOT EXISTS due_jobs ON jobs(state,due);
 CREATE TABLE IF NOT EXISTS archived(path TEXT PRIMARY KEY,created INTEGER);
 CREATE TABLE IF NOT EXISTS approvals(path TEXT PRIMARY KEY,version INTEGER,reference TEXT);
 CREATE TABLE IF NOT EXISTS publications(path TEXT,version INTEGER,created INTEGER,action TEXT);`);
}
export function stageCatalog(s, rows, revision) {
  const { transaction, run, one } = s;
  const current = () => one("SELECT * FROM imports ORDER BY id DESC LIMIT 1");
  const counts = Object.fromEntries(
    locales.map((l) => [l, rows.filter((r) => r.lang === l).length]),
  );
  check(
    new Set(rows.map((r) => r.path)).size === rows.length &&
      rows.every((r) => locales.includes(r.lang)) &&
      Object.values(counts).every((n) => n > 0 && n === counts.en) &&
      rows.every(
        (r) =>
          r.fields.length &&
          r.title &&
          r.path.startsWith("/") &&
          r.lang === (locales.find((l) => r.path.split("/")[1] === l) || "en"),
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
