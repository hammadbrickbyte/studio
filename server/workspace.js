import { structured } from "./rich.js";
import { draft, token, check } from "./store.js";
export function workspace(db, demo, secrets) {
  db.exec(`
 PRAGMA busy_timeout=5000;
 PRAGMA journal_mode=WAL;
 CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,created INTEGER,event TEXT,subject TEXT);
 PRAGMA foreign_keys=ON;
 CREATE TABLE IF NOT EXISTS secrets(kind TEXT,id TEXT,value TEXT,expires INTEGER,PRIMARY KEY(kind,id));
 CREATE TABLE IF NOT EXISTS drafts(id INTEGER PRIMARY KEY AUTOINCREMENT,title TEXT,html TEXT,updated INTEGER);
 CREATE TABLE IF NOT EXISTS versions(id INTEGER PRIMARY KEY,draft INTEGER REFERENCES drafts(id) ON DELETE CASCADE,title TEXT,html TEXT,updated INTEGER);
 CREATE TABLE IF NOT EXISTS contacts(email TEXT PRIMARY KEY,joined INTEGER,active INTEGER,unsubscribe TEXT UNIQUE);
 CREATE TABLE IF NOT EXISTS campaigns(id INTEGER PRIMARY KEY AUTOINCREMENT,subject TEXT,html TEXT,due INTEGER,cancelled INTEGER DEFAULT 0);
 CREATE TABLE IF NOT EXISTS deliveries(campaign INTEGER REFERENCES campaigns(id),email TEXT REFERENCES contacts(email),status TEXT DEFAULT 'queued',attempts INTEGER DEFAULT 0,retry INTEGER DEFAULT 0,PRIMARY KEY(campaign,email));
 `);
  if (demo) db.exec("DELETE FROM secrets");
  const run = (sql, ...a) => db.prepare(sql).run(...a);
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const one = (sql, ...a) => db.prepare(sql).get(...a);
  function transaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const value = fn();
      db.exec("COMMIT");
      return value;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  transaction(() => {
    for (const table of ["drafts", "versions"]) {
      if (
        !all("PRAGMA table_info(" + table + ")").some((c) => c.name === "rich")
      )
        db.exec(
          "ALTER TABLE " +
            table +
            " ADD COLUMN rich TEXT CHECK(rich IS NULL OR json_valid(rich))",
        );
    }
  });
  function save(input, id) {
    const { title, html, rich } = structured(draft.parse(input));
    const json = JSON.stringify(rich);
    return transaction(() => {
      const now = Date.now();
      if (!id)
        id = run(
          "INSERT INTO drafts(title,html,updated,rich) VALUES(?,?,?,?)",
          title,
          html,
          now,
          json,
        ).lastInsertRowid;
      else {
        const prev = one("SELECT * FROM drafts WHERE id=?", id);
        check(prev, "Draft not found", 404);
        check(
          input.updated === prev.updated,
          "A newer version exists. Copy your changes before reloading.",
          409,
        );
        if (prev.title === title && prev.html === html) return prev;
        run(
          "INSERT INTO versions(draft,title,html,updated,rich) VALUES(?,?,?,?,?)",
          id,
          prev.title,
          prev.html,
          prev.updated,
          prev.rich,
        );
        run(
          "UPDATE drafts SET title=?,html=?,updated=?,rich=? WHERE id=?",
          title,
          html,
          Math.max(now, prev.updated + 1),
          json,
          id,
        );
      }
      return one("SELECT * FROM drafts WHERE id=?", id);
    });
  }
  if (demo && !one("SELECT 1 FROM sqlite_master WHERE name='demo_seed'")) {
    db.exec("CREATE TABLE demo_seed(done INTEGER)");
    for (const [i, title, body] of [
      [
        1,
        "The summer collection is here",
        "Explore lightweight layers and a fresh palette for the warmer days ahead.",
      ],
      [
        2,
        "Welcome to our newsletter",
        "Thanks for joining us. Expect a monthly note with new releases, useful tips and stories from the team.",
      ],
      [
        3,
        "Behind the scenes at Studio",
        "Take a look inside our creative process, from the first pencil sketch to the final design.",
      ],
      [
        4,
        "A guide to organic growth",
        "Learn how to find search topics your customers care about and turn them into practical guides.",
      ],
    ]) {
      const d = save({ title, html: "<p>" + body + "</p>" });
      run(
        "UPDATE drafts SET updated=? WHERE id=?",
        Date.now() - i * i * 3600000,
        d.id,
      );
    }
    for (const name of ["sam", "ana", "alex", "lee"])
      run(
        "INSERT INTO contacts VALUES(?,?,1,?)",
        name + "@example.com",
        Date.now(),
        token(),
      );
  }
  return {
    audit: (event, subject = "") =>
      run(
        "INSERT INTO audit(created,event,subject) VALUES(?,?,?)",
        Date.now(),
        event,
        subject,
      ),
    db,
    run,
    all,
    one,
    transaction,
    ...secrets({ one, run }),
    save,
    demo,
  };
}
