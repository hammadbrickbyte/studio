import { tags } from "./rich.js";
import { workspace } from "./workspace.js";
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
    allowedTags: tags,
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
  const session = workspace(db, demo, ({ one, run }) => {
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
    return { put, get, drop };
  });
  return { ...session, config, base: origin.origin, local };
}
