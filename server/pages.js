import { parse, serialize, parseFragment } from "parse5";
import { z } from "zod";
import { pages, render, origin } from "../.site/src/pages.mjs";
import { server as original } from "../.site/server.mjs";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { check, clean, hash } from "./store.js";

const langs = ["en", "de", "fr", "it", "nl", "ru"];
const own = (path) => Object.hasOwn(pages, path);
const pathSchema = z
  .string()
  .max(220)
  .regex(/^\/(?:[a-z0-9-]+(?:\/[a-z0-9-]+)*)?$/);
const spec = z.object({
  path: pathSchema,
  title: z.string().trim().min(1).max(300),
  desc: z.string().max(1500),
  html: z.string().max(100000).transform(clean),
  fields: z.array(z.string().max(16000)).max(2000),
  version: z.number().int(),
  source: z.string(),
});
const attr = (el, key) => el.attrs?.find((a) => a.name === key)?.value;
const set = (el, key, value) => {
  const a = el.attrs.find((a) => a.name === key);
  if (a) a.value = value;
};
function walk(node, fn) {
  if (fn(node) === false) return;
  node.childNodes?.forEach((child) => walk(child, fn));
}
export function source(path) {
  const existing = own(path);
  const lang =
    pages[path]?.lang ||
    langs.find((l) => path.startsWith("/" + l + "/")) ||
    "en";
  const template = existing
    ? path
    : (lang === "en" ? "" : "/" + lang) + "/about";
  const doc = parse(render(template));
  let main;
  walk(doc, (node) => {
    if (node.tagName === "main") main = node;
  });
  const nodes = [],
    labels = [];
  if (existing)
    walk(main, (node) => {
      if (
        ["script", "style", "svg", "noscript", "textarea"].includes(
          node.tagName,
        )
      )
        return false;
      if (node.nodeName === "#text" && node.value.trim()) {
        nodes.push(node);
        let parent = node.parentNode;
        while (["span", "em", "b", "i", "strong"].includes(parent.tagName))
          parent = parent.parentNode;
        labels.push(parent.tagName);
      }
    });
  const fields = nodes.map((n) => n.value.trim());
  const title = pages[path]?.title || "",
    desc = pages[path]?.desc || "";
  const data = {
    path,
    lang,
    title,
    desc,
    html: "",
    fields,
    labels,
    existing,
    source: hash(JSON.stringify({ existing, fields, title, desc })),
    version: 0,
  };
  return { doc, main, nodes, data };
}
function output(src, edit, clarityId) {
  const { doc, main, nodes, data } = src;
  check(
    data.source === edit.source,
    "Source changed. Review the latest Aurelium copy first.",
    409,
  );
  const title = edit.title.includes("Aurelium Studio")
    ? edit.title
    : edit.title + " | Aurelium Studio";
  const url = origin + data.path;
  nodes.forEach((node, i) => {
    node.value = node.value.replace(/\S[\s\S]*\S|\S/, () => edit.fields[i]);
  });
  if (!data.existing) {
    main.childNodes = [];
    set(main, "data-path", data.path);
    const heading = parseFragment(
      '<div class="heading wrap" style="padding-top:10rem"><h1>Title</h1></div>',
    ).childNodes[0];
    heading.childNodes[0].childNodes[0].value = edit.title;
    main.childNodes.push(heading);
  }
  if (edit.html)
    main.childNodes.push(
      ...parseFragment(
        '<article class="wrap block"><div class="prose">' +
          edit.html +
          "</div></article>",
      ).childNodes,
    );
  walk(doc, (el) => {
    if (el.tagName === "title") el.childNodes[0].value = title;
    if (el.tagName === "body" && !data.existing)
      set(el, "class", "inner policy-page");
    if (el.tagName === "meta") {
      const key = attr(el, "property") || attr(el, "name");
      if (["description", "og:description"].includes(key))
        set(el, "content", edit.desc);
      if (key === "og:url") set(el, "content", url);
      if (key === "og:title") set(el, "content", title);
    }
    if (el.tagName === "head" && !data.existing)
      el.childNodes = el.childNodes.filter(
        (n) => !(n.tagName === "link" && attr(n, "rel") === "alternate"),
      );
    if (el.tagName === "link" && attr(el, "rel") === "canonical")
      set(el, "href", url);
    if (el.tagName === "script" && attr(el, "type") === "application/ld+json") {
      const json = JSON.parse(el.childNodes[0].value);
      Object.assign(json, { url, description: edit.desc });
      if (!data.existing) json.name = edit.title;
      if (json.headline && data.existing)
        json.headline = mainHeading(main) || json.headline;
      el.childNodes[0].value = JSON.stringify(json).replaceAll("<", "\\u003c");
    }
  });
  return tracking(serialize(doc), clarityId);
}
function mainHeading(main) {
  let result = "";
  walk(main, (n) => {
    if (n.tagName === "h1")
      walk(n, (c) => {
        if (c.nodeName === "#text") result += c.value;
      });
  });
  return result.trim();
}
function tracking(html, id) {
  if (!id) return html;
  return html.replace(
    "</body>",
    '<script defer src="/studio-consent.js" data-project="' +
      id +
      '"></script></body>',
  );
}
export function pageService(s) {
  const { one, all, run, db } = s;
  db.exec(`CREATE TABLE IF NOT EXISTS revisions(id INTEGER PRIMARY KEY AUTOINCREMENT,path TEXT,created INTEGER,data TEXT);
 CREATE INDEX IF NOT EXISTS routes ON revisions(path,id);
 CREATE TABLE IF NOT EXISTS releases(path TEXT PRIMARY KEY,id INTEGER REFERENCES revisions(id),html TEXT);`);
  const latest = (path) =>
    one("SELECT * FROM revisions WHERE path=? ORDER BY id DESC LIMIT 1", path);
  function list() {
    const routes = new Map(
      Object.entries(pages).map(([path, p]) => [
        path,
        { path, lang: p.lang, title: p.title, status: "Synced" },
      ]),
    );
    for (const r of all(
      "SELECT r.*,l.id as live FROM revisions r LEFT JOIN releases l ON r.path=l.path WHERE r.id IN (SELECT max(id) FROM revisions GROUP BY path)",
    )) {
      const edit = JSON.parse(r.data);
      routes.set(r.path, {
        path: r.path,
        title: edit.title,
        lang: edit.lang,
        status: r.live === r.id ? "Published" : "Draft",
        updated: r.created,
      });
    }
    return [...routes.values()];
  }
  function read(path, id) {
    pathSchema.parse(path);
    const { data } = source(path);
    const current = latest(path);
    const row = id
      ? one("SELECT * FROM revisions WHERE path=? AND id=?", path, id)
      : current;
    const history = all(
      "SELECT id,created FROM revisions WHERE path=? ORDER BY id DESC LIMIT 25",
      path,
    );
    const live = one("SELECT id FROM releases WHERE path=?", path)?.id;
    const saved = row && JSON.parse(row.data);
    return {
      ...data,
      ...saved,
      labels: data.labels,
      history,
      live,
      version: current?.id || 0,
      conflict: !!saved && saved.source !== data.source,
    };
  }
  function save(input) {
    const edit = spec.parse(input);
    const path = edit.path;
    check(
      own(path) ||
        !/^\/(?:assets|api|journal|404|en)(?:\/|$)|^\/(?:de|nl|fr|ru|it)\/404$/.test(
          path,
        ),
      "Reserved website path",
    );
    const { data } = source(path);
    check(
      data.source === edit.source && data.fields.length === edit.fields.length,
      "Source changed. Reload before saving.",
      409,
    );
    check(
      edit.version === (latest(path)?.id || 0),
      "A newer version exists. Reload before saving.",
      409,
    );
    run(
      "INSERT INTO revisions(path,created,data) VALUES(?,?,?)",
      path,
      Date.now(),
      JSON.stringify({ ...edit, lang: data.lang, existing: data.existing }),
    );
    return read(path);
  }
  function publish(path, version) {
    const edit = read(path);
    check(version && version === edit.version, "Save before publishing", 409);
    const html = output(source(path), edit);
    run("INSERT OR REPLACE INTO releases VALUES(?,?,?)", path, version, html);
    return read(path);
  }
  function mount(app) {
    app.get("/api/pages", (_, res) => res.json(list()));
    app.get("/api/page", (req, res) =>
      res.json(read(req.query.path, Number(req.query.id))),
    );
    app.get("/api/source", (req, res) =>
      res.json(source(pathSchema.parse(req.query.path)).data),
    );
    app.post("/api/page", (req, res) => res.json(save(req.body)));
    app.post("/api/publish", (req, res) =>
      res.json(publish(req.body.path, req.body.version)),
    );
    app.post("/api/unpublish", (req, res) => {
      const path = pathSchema.parse(req.body.path);
      run("DELETE FROM releases WHERE path=?", path);
      res.json(read(path));
    });
    app.post("/api/preview", (req, res) => {
      const edit = spec.parse(req.body);
      const src = source(edit.path);
      check(src.nodes.length === edit.fields.length, "Invalid fields");
      res.json({ html: output(src, edit) });
    });
  }
  const id = s.config.CLARITY_PROJECT_ID;
  check(!id || /^[a-z0-9]+$/i.test(id), "Invalid Clarity project ID");
  const consent = readFileSync(new URL("./consent.js", import.meta.url));
  const server = createServer((req, res) => {
    const path = req.url.split("?")[0].replace(/\/+$/, "") || "/";
    if (!["GET", "HEAD"].includes(req.method))
      return original.emit("request", req, res);
    if (path === "/studio-consent.js") {
      res.setHeader("Content-Type", "application/javascript");
      return res.end(consent);
    }
    if (path === "/sitemap.xml") {
      const paths = new Set([
        ...Object.keys(pages),
        ...all("SELECT path FROM releases").map((r) => r.path),
      ]);
      res.setHeader("Content-Type", "application/xml");
      return res.end(
        '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
          [...paths]
            .map((p) => "<url><loc>" + origin + p + "</loc></url>")
            .join("") +
          "</urlset>",
      );
    }
    const live = one("SELECT html FROM releases WHERE path=?", path);
    if (!live && !own(path)) return original.emit("request", req, res);
    if (s.config.PUBLIC_SITE !== "1") res.setHeader("X-Robots-Tag", "noindex");
    const allow = id ? " https://*.clarity.ms https://c.bing.com" : "";
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'" +
        allow +
        "; img-src 'self'" +
        allow +
        "; connect-src 'self'" +
        allow,
    );
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache");
    res.end(tracking(live?.html || render(path), id));
  });
  return { server, mount, read, list, save, publish };
}
