import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import {
  randomBytes,
  createHash,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import sanitize from "sanitize-html";
import { z } from "zod";

export const token = () => randomBytes(32).toString("base64url");
export const hash = (value) =>
  createHash("sha256").update(value).digest("base64url");
export function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status, public: true });
}
export function clean(html) {
  return sanitize(html, {
    allowedTags: [
      "p",
      "strong",
      "b",
      "em",
      "i",
      "u",
      "s",
      "ul",
      "ol",
      "li",
      "a",
      "blockquote",
      "h1",
      "h2",
      "h3",
      "pre",
      "code",
      "br",
      "hr",
    ],
    allowedAttributes: { a: ["href"] },
    allowedSchemes: ["https", "http", "mailto"],
    allowProtocolRelative: false,
  });
}
export const draft = z.object({
  title: z.string().trim().min(1).max(180),
  html: z.string().max(100000).transform(clean),
});
export function createStore(env) {
  const demo = !env.ADMIN_PASSWORD;
  const origin = new URL(
    env.BASE_URL || "http://localhost:" + (env.PORT || 3000),
  );
  const local = ["127.0.0.1", "localhost"].includes(origin.hostname);
  check(local || origin.protocol === "https:", "BASE_URL must use HTTPS");
  check(
    origin.href === origin.origin + "/" && !origin.username && !origin.password,
    "Use just an origin in BASE_URL",
  );
  check(
    !demo || (local && env.NODE_ENV !== "production"),
    "Set ADMIN_PASSWORD before deploying",
  );
  check(
    demo || (env.ADMIN_PASSWORD.length >= 14 && env.APP_SECRET?.length >= 32),
    "Use a password of at least 14 characters and a random APP_SECRET (32+ characters)",
  );
  if (!demo && env.NODE_ENV === "production")
    check(origin.protocol === "https:", "Production requires HTTPS");
  if (env.NODE_ENV === "production") {
    check(
      !env.MEMORY && env.STUDIO_DATA && env.DATA_DIRECTORY,
      "Use persistent STUDIO_DATA and DATA_DIRECTORY",
    );
    check(
      env.SITE_URL === "https://aureliumstudio.com" &&
        origin.hostname !== "aureliumstudio.com",
      "Use separate HTTPS origins for Studio and Aurelium.",
    );
  }
  check(
    !env.PORT || Number(env.PORT) !== Number(env.SITE_PORT || 3100),
    "Set separate ports",
  );
  if (!demo) {
    check(
      !env.GA4_PROPERTY_ID || /^\d+$/.test(env.GA4_PROPERTY_ID),
      "Invalid GA4 property",
    );
    check(
      !env.GSC_SITE_URL ||
        /^(sc-domain:aureliumstudio\.com|https:\/\/aureliumstudio\.com\/.*)$/.test(
          env.GSC_SITE_URL,
        ),
      "Use an Aurelium Search Console property",
    );
    check(!env.OPENAI_API_KEY || env.OPENAI_MODEL, "Set OPENAI_MODEL");
    if (env.GA4_TIME_ZONE)
      new Intl.DateTimeFormat("en", { timeZone: env.GA4_TIME_ZONE });
  }
  const config = demo ? {} : env;
  const key = createHash("sha256")
    .update(config.APP_SECRET || token())
    .digest();
  const dir = env.STUDIO_DATA || "data";
  if (!env.MEMORY) mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(
    env.MEMORY
      ? ":memory:"
      : dir + "/" + (demo ? "demo" : "studio") + ".sqlite",
  );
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
  function put(kind, id, data, ttl = 0) {
    const iv = randomBytes(12),
      cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(Buffer.from(kind + hash(id)));
    const value = Buffer.concat([
      iv,
      cipher.update(JSON.stringify(data)),
      cipher.final(),
      cipher.getAuthTag(),
    ]);
    run(
      "INSERT OR REPLACE INTO secrets VALUES(?,?,?,?)",
      kind,
      hash(id),
      value,
      ttl ? Date.now() + ttl : 0,
    );
  }
  function drop(kind, id) {
    run("DELETE FROM secrets WHERE kind=? AND id=?", kind, hash(id));
  }
  function get(kind, id) {
    const row = one(
      "SELECT * FROM secrets WHERE kind=? AND id=? AND (expires=0 OR expires>?)",
      kind,
      hash(id),
      Date.now(),
    );
    if (!row) return;
    const value = row.value,
      decipher = createDecipheriv("aes-256-gcm", key, value.slice(0, 12));
    decipher.setAuthTag(value.slice(-16));
    decipher.setAAD(Buffer.from(kind + hash(id)));
    return JSON.parse(
      Buffer.concat([
        decipher.update(value.slice(12, -16)),
        decipher.final(),
      ]).toString(),
    );
  }
  function save(input, id) {
    const { title, html } = draft.parse(input);
    return transaction(() => {
      const now = Date.now();
      if (!id)
        id = run(
          "INSERT INTO drafts(title,html,updated) VALUES(?,?,?)",
          title,
          html,
          now,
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
          "INSERT INTO versions(draft,title,html,updated) VALUES(?,?,?,?)",
          id,
          prev.title,
          prev.html,
          prev.updated,
        );
        run(
          "UPDATE drafts SET title=?,html=?,updated=? WHERE id=?",
          title,
          html,
          Math.max(now, prev.updated + 1),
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
    put,
    get,
    drop,
    save,
    config,
    demo,
    base: origin.origin,
    local,
  };
}
