import { parse, serialize, parseFragment } from "parse5";
import { z } from "zod";
import { pages, render, origin, sitemap } from "../.site/src/pages.mjs";
import { server as original } from "../.site/server.mjs";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { check, hash } from "./store.js";

const langs = ["en", "de", "fr", "it", "nl", "ru"];
const own = (path) => Object.hasOwn(pages, path);
import { spec, pathSchema, validate, blocks, esc } from "./content.js";
import { imagePath, serveImage } from "./media.js";
import { catalog, typeFor, media } from "./catalog.js";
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
  const attributes = [],
    attrLabels = [],
    targets = [],
    keys = [],
    seen = new Map();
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
      const name =
        node.tagName === "a" ? "href" : node.tagName === "img" ? "alt" : null;
      if (
        name &&
        (name === "alt" || attr(node, name)) &&
        !/^(https:\/\/(auth\.aureliumstudio\.com|cal\.com)|#)/.test(
          attr(node, name) || "",
        )
      ) {
        targets.push({ node, name });
        attributes.push(attr(node, name) ?? "");
        attrLabels.push(name === "alt" ? "Image alt" : "Link");
      }
      if (node.nodeName === "#text" && node.value.trim()) {
        nodes.push(node);
        let parent = node.parentNode;
        while (["span", "em", "b", "i", "strong"].includes(parent.tagName))
          parent = parent.parentNode;
        labels.push(parent.tagName);
        let key = "";
        for (let el = parent; el && el !== main; el = el.parentNode)
          key +=
            "/" +
            el.tagName +
            "." +
            (attr(el, "id") || attr(el, "class") || "");
        const n = seen.get(key) || 0;
        seen.set(key, n + 1);
        keys.push(hash(key).slice(0, 14) + "-" + n);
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
    keys,
    attributes,
    attrLabels,
    sections: [],
    type: typeFor(pages[path]?.slug || ""),
    group: existing ? "/" + pages[path].slug : "",
    noindex: false,
    nav: false,
    social: "",
    existing,
    source: hash(
      JSON.stringify({ existing, fields, title, desc, attributes, keys }),
    ),
    version: 0,
  };
  return { doc, main, nodes, targets, data };
}
function output(src, edit, clarityId) {
  const { doc, main, nodes, targets, data } = src;
  check(
    data.source === edit.source,
    "Source changed. Review the latest Aurelium copy first.",
    409,
  );
  validate(edit, data);
  targets.forEach(({ node, name }, i) => {
    if (attr(node, name) === undefined)
      node.attrs.push({ name, value: edit.attributes[i] });
    else set(node, name, edit.attributes[i]);
  });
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
  if (edit.html || edit.sections?.length)
    main.childNodes.push(
      ...parseFragment(
        '<article class="wrap block"><div class="prose">' +
          edit.html +
          blocks(edit.sections) +
          "</div></article>",
      ).childNodes,
    );
  walk(doc, (el) => {
    if (el.tagName === "title" && el.parentNode.tagName === "head")
      el.childNodes[0].value = title;
    if (el.tagName === "body" && !data.existing)
      set(el, "class", "inner policy-page");
    if (el.tagName === "meta") {
      const key = attr(el, "property") || attr(el, "name");
      if (["description", "og:description"].includes(key))
        set(el, "content", edit.desc);
      if (key === "og:url") set(el, "content", url);
      if (key === "og:title") set(el, "content", edit.social || title);
    }
    if (el.tagName === "head" && edit.noindex)
      el.childNodes.push(
        ...parseFragment('<meta name="robots" content="noindex">').childNodes,
      );
    if (!data.existing && attr(el, "aria-current") === "page")
      el.attrs = el.attrs.filter((a) => a.name !== "aria-current");
    if (!data.existing && attr(el, "class") === "locales") el.childNodes = [];
    if (el.tagName === "head" && !data.existing)
      el.childNodes = el.childNodes.filter(
        (n) => !(n.tagName === "link" && attr(n, "rel") === "alternate"),
      );
    if (el.tagName === "link" && attr(el, "rel") === "canonical")
      set(el, "href", url);
    if (el.tagName === "script" && attr(el, "type") === "application/ld+json") {
      const json = JSON.parse(el.childNodes[0].value);
      Object.assign(json, { url, description: edit.desc });
      if (!data.existing) {
        json.name = edit.title;
        json["@type"] = "WebPage";
      }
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
  const sync = catalog(s, source);
  db.exec(
    "CREATE TABLE IF NOT EXISTS redirects(path TEXT PRIMARY KEY,target TEXT,created INTEGER)",
  );
  // The first Studio schema hashed only the original text. Upgrade matching
  // snapshots without changing any stored revision or its published HTML.
  function compatible(edit, base) {
    if (!edit || edit.base || !base) return edit;
    const { existing, fields, title, desc } = base;
    if (edit.source !== hash(JSON.stringify({ existing, fields, title, desc })))
      return edit;
    return { ...edit, base, source: base.source, attributes: base.attributes };
  }
  const published = () =>
    all("SELECT r.data FROM revisions r JOIN releases l ON r.id=l.id").map(
      (r) => JSON.parse(r.data),
    );
  const author = s.demo ? "Local demo" : "Owner";
  function decorate(path, html, preview) {
    const live = preview
        ? [...published().filter((r) => r.path !== path), preview]
        : published(),
      self = live.find((x) => x.path === path);
    const lang = pages[path]?.lang || self?.lang;
    if (!own(path) && self) {
      const related = live.filter(
        (x) =>
          x.path === path ||
          (self.group && self.group === x.group && !own(x.path)),
      );
      html = html
        .replace(
          "</head>",
          () =>
            related
              .map(
                (x) =>
                  '<link rel="alternate" hreflang="' +
                  x.lang +
                  '" href="' +
                  origin +
                  x.path +
                  '">',
              )
              .join("") + "</head>",
        )
        .replace(
          '<div class="locales">',
          () =>
            '<div class="locales">' +
            related
              .map(
                (x) =>
                  '<a lang="' +
                  x.lang +
                  '" hreflang="' +
                  x.lang +
                  '" href="' +
                  x.path +
                  '">' +
                  x.lang.toUpperCase() +
                  "</a>",
              )
              .join(""),
        );
    }
    const links = live
      .filter((x) => x.nav && lang === x.lang)
      .map((x) => '<a href="' + x.path + '">' + esc(x.title) + "</a>")
      .join("");
    return links
      ? html.replace(/<div class="foot-legal">/, (m) => m + links)
      : html;
  }
  function list(q = "") {
    const routes = new Map(
      [...sync.index].map(([path, p]) => [
        path,
        {
          path,
          lang: p.lang,
          title: p.title,
          type: p.type,
          status: "Synced",
          revision: sync.revision,
        },
      ]),
    );
    const search = new Map();
    for (const r of all(
      "SELECT r.*,l.id AS live FROM revisions r LEFT JOIN releases l ON r.path=l.path WHERE r.id IN (SELECT max(id) FROM revisions GROUP BY path)",
    )) {
      const edit = JSON.parse(r.data),
        base = sync.index.get(r.path);
      if (q)
        search.set(
          r.path,
          [
            edit.desc,
            ...edit.fields,
            edit.html,
            ...(edit.sections || []).map(
              (x) => x.text + " " + (x.answer || ""),
            ),
          ].join(" "),
        );
      routes.set(r.path, {
        path: r.path,
        title: edit.title,
        type: edit.type || base?.type || "Standard",
        lang: edit.lang,
        revision: sync.revision,
        live: r.live,
        editor: author,
        status:
          base && base.source !== compatible(edit, base).source
            ? "Conflict"
            : r.live === r.id
              ? "Published"
              : r.live
                ? "Pending changes"
                : "Draft",
        updated: r.created,
      });
    }
    for (const r of all("SELECT * FROM jobs"))
      if (routes.has(r.path) && routes.get(r.path).status !== "Conflict")
        routes.get(r.path).status = r.state;
    for (const r of all("SELECT * FROM archived"))
      if (routes.has(r.path)) routes.get(r.path).status = "Archived";
    for (const path of sync.removed) {
      if (!routes.has(path)) {
        const p = read(path);
        routes.set(path, {
          path,
          title: p.title,
          lang: p.lang,
          type: p.type,
          revision: sync.revision,
        });
      }
      routes.get(path).status = "Removed";
    }
    for (const r of all("SELECT path FROM redirects"))
      if (!own(r.path) && routes.has(r.path))
        routes.get(r.path).status = "Redirect";
    return [...routes.values()].filter(
      (r) =>
        !q ||
        [
          r.path,
          r.title,
          search.get(r.path) ?? sync.index.get(r.path)?.fields.join(" "),
        ]
          .join(" ")
          .toLowerCase()
          .includes(q.toLowerCase()),
    );
  }
  function read(path, id) {
    pathSchema.parse(path);
    const snapshot =
      sync.removed.includes(path) &&
      one(
        "SELECT b.data FROM manifest m JOIN bases b ON b.digest=m.digest WHERE m.path=? ORDER BY m.id DESC LIMIT 1",
        path,
      );
    const data =
        sync.index.get(path) ||
        (snapshot ? JSON.parse(snapshot.data) : source(path).data),
      current = latest(path);
    const row = id
      ? one("SELECT * FROM revisions WHERE path=? AND id=?", path, id)
      : current;
    check(!id || row, "Revision not found", 404);
    const saved = row && compatible(JSON.parse(row.data), data);
    const history = all(
      "SELECT id,created FROM revisions WHERE path=? ORDER BY id DESC",
      path,
    );
    const live = one("SELECT id FROM releases WHERE path=?", path)?.id;
    const conflict = !!saved && saved.source !== data.source;
    const doc = {
      ...data,
      ...saved,
      labels: saved?.base?.labels || data.labels,
      history,
      live,
      version: current?.id || 0,
      author,
      conflict,
      revision: sync.revision,
      archived: !!one("SELECT 1 FROM archived WHERE path=?", path),
      job: one("SELECT * FROM jobs WHERE path=?", path),
      removed: sync.removed.includes(path),
      redirect: one("SELECT target FROM redirects WHERE path=?", path)?.target,
    };
    if (conflict) doc.upstream = source(path).data;
    const reference =
      doc.group && doc.lang !== "en"
        ? doc.existing
          ? doc.group
          : one(
              "SELECT path FROM revisions WHERE id IN (SELECT max(id) FROM revisions GROUP BY path) AND json_extract(data,'$.lang')='en' AND json_extract(data,'$.group')=?",
              doc.group,
            )?.path
        : null;
    if (
      reference &&
      reference !== path &&
      (own(reference) || latest(reference))
    ) {
      const ref = latest(reference);
      doc.reference = {
        path: reference,
        stamp: (ref?.id || 0) + ":" + (sync.index.get(reference)?.source || ""),
      };
      const approval = one("SELECT * FROM approvals WHERE path=?", path);
      doc.approval =
        approval?.version === doc.version &&
        approval.reference === doc.reference.stamp
          ? "Approved"
          : approval
            ? "Outdated"
            : "Awaiting review";
    }
    return structuredClone(doc);
  }
  function save(input) {
    return s.transaction(() => {
      const edit = spec.parse(input),
        path = edit.path;
      check(
        edit.version === (latest(path)?.id || 0),
        "A newer version exists. Compare your edits before saving.",
        409,
      );
      const data = source(path).data;
      check(
        !sync.removed.includes(path),
        "Removed upstream. Duplicate into a new URL for review.",
        409,
      );
      if (!own(path)) {
        const segment = path.split("/").slice(data.lang === "en" ? 1 : 2)[0];
        check(
          segment &&
            ![
              "assets",
              "studio-media",
              "api",
              "journal",
              "404",
              "en",
              "login",
              "internal",
              "private",
              "mcp",
              "unsubscribe",
              ...langs,
            ].includes(segment),
          "Reserved website path",
        );
        check(
          !input.lang || data.lang === input.lang,
          "Language prefix mismatch",
        );
        if (edit.group)
          check(
            !own(edit.group) &&
              !all(
                "SELECT data FROM revisions WHERE id IN (SELECT max(id) FROM revisions GROUP BY path) UNION SELECT data FROM revisions WHERE id IN (SELECT id FROM releases)",
              )
                .map((r) => JSON.parse(r.data))
                .some(
                  (r) =>
                    r.path !== path &&
                    r.lang === data.lang &&
                    r.group === edit.group,
                ),
            "Translation group already contains this language or source URL",
          );
      } else {
        edit.group = data.group;
        edit.type = data.type;
      }
      validate(edit, data);
      run(
        "INSERT INTO revisions(path,created,data) VALUES(?,?,?)",
        path,
        Date.now(),
        JSON.stringify({
          ...edit,
          lang: data.lang,
          existing: data.existing,
          base: data,
        }),
      );
      run("DELETE FROM archived WHERE path=?", path);
      run(
        "UPDATE jobs SET state='Failed',reason='Newer draft saved. Review and schedule again.' WHERE path=?",
        path,
      );
      s.audit("draft.saved", path);
      return read(path);
    });
  }
  function ready(path, version) {
    const edit = read(path);
    check(
      version &&
        version === edit.version &&
        !edit.conflict &&
        !edit.removed &&
        !edit.archived,
      "Save and resolve conflicts before publishing",
      409,
    );
    check(
      !edit.approval || edit.approval === "Approved",
      "Approve the current translation first",
      409,
    );
    check(!edit.redirect, "Remove the redirect before publishing", 409);
    check(
      edit.sections.every(
        (b) => b.text.trim() && (b.kind !== "FAQ" || b.answer.trim()),
      ),
      "Complete or remove empty sections before publication.",
    );
    check(edit.live !== version, "Already published", 409);
    return edit;
  }
  function publish(path, version) {
    return s.transaction(() => {
      const edit = ready(path, version);
      const html = output(source(path), edit);
      run("INSERT OR REPLACE INTO releases VALUES(?,?,?)", path, version, html);
      check(
        one("SELECT html FROM releases WHERE path=?", path)?.html === html &&
          html.includes('rel="canonical" href="' + origin + path + '"'),
        "Release verification failed",
        500,
      );
      run(
        "INSERT INTO publications VALUES(?,?,?,'publish')",
        path,
        version,
        Date.now(),
      );
      run("DELETE FROM jobs WHERE path=?", path);
      s.audit("release.published", path);
      return read(path);
    });
  }
  async function verifyRoute(path, version) {
    if (server.listening) {
      const address = server.address();
      const host =
        address.address === "0.0.0.0" ? "127.0.0.1" : address.address;
      const response = await fetch(
        "http://" +
          (host.includes(":") ? "[" + host + "]" : host) +
          ":" +
          address.port +
          path,
        { signal: AbortSignal.timeout(5000) },
      );
      check(
        response.ok &&
          response.headers.get("x-studio-release") === String(version) &&
          (await response.text()).includes(
            'rel="canonical" href="' + origin + path + '"',
          ),
        "Published snapshot saved but HTTP verification failed. Check website health.",
        502,
      );
    }
  }
  async function tick() {
    for (const job of all(
      "SELECT * FROM jobs WHERE state='Scheduled' AND due<=? ORDER BY due LIMIT 5",
      Date.now(),
    )) {
      // A previous route check may have yielded to a cancellation or reschedule.
      if (
        !one(
          "SELECT 1 FROM jobs WHERE path=? AND state='Scheduled' AND version=? AND due=?",
          job.path,
          job.version,
          job.due,
        )
      )
        continue;
      try {
        publish(job.path, job.version);
        await verifyRoute(job.path, job.version);
      } catch (e) {
        run(
          "INSERT INTO jobs(path,version,due,state,reason) VALUES(?,?,?,'Failed',?) ON CONFLICT(path) DO UPDATE SET state='Failed',reason=excluded.reason WHERE jobs.version=excluded.version",
          job.path,
          job.version,
          job.due,
          e.public
            ? e.message
            : "Verify website health and check the published version.",
        );
        s.audit("release.failed", job.path);
      }
    }
  }
  function mount(app) {
    app.post("/api/redirect", (req, res) => {
      const { path, version, target } = req.body,
        doc = read(path);
      check(
        !own(path) &&
          !doc.removed &&
          doc.version &&
          doc.version === version &&
          !doc.live &&
          !doc.job,
        "Choose an unpublished Studio URL without a schedule.",
        409,
      );
      if (target) {
        pathSchema.parse(target);
        check(
          target !== path &&
            (own(target) || one("SELECT 1 FROM releases WHERE path=?", target)),
          "Choose a published destination.",
        );
        check(
          doc.lang === read(target).lang,
          "Choose a destination in the same language.",
        );
        run(
          "INSERT OR REPLACE INTO redirects VALUES(?,?,?)",
          path,
          target,
          Date.now(),
        );
      } else run("DELETE FROM redirects WHERE path=?", path);
      s.audit(target ? "redirect.approved" : "redirect.removed", path);
      res.json(read(path));
    });
    app.get("/api/pages", (req, res) =>
      res.json(
        list(
          z
            .string()
            .max(300)
            .parse(req.query.q || ""),
        ),
      ),
    );
    app.get("/api/page", (req, res) =>
      res.json(read(req.query.path, Number(req.query.id))),
    );
    app.get("/api/source", (req, res) =>
      res.json(source(pathSchema.parse(req.query.path)).data),
    );
    app.get(/^\/studio-media\//, (req, res) => serveImage(req.path, res));
    app.get("/api/media", (_, res) => {
      const edits = all(
        "SELECT path,data FROM revisions WHERE id IN (SELECT max(id) FROM revisions GROUP BY path) OR id IN (SELECT id FROM releases)",
      ).map((r) => JSON.parse(r.data));
      res.json(
        media.map((m) => ({
          ...m,
          compact: imagePath(m.url, "compact"),
          wide: imagePath(m.url, "wide"),
          uses: [
            ...new Set(
              [...sync.index.values()]
                .filter((p) => p.assets.includes(m.url))
                .map((p) => p.path)
                .concat(
                  edits
                    .filter((r) =>
                      r.sections?.some(
                        (b) => b.kind === "Image" && b.url === m.url,
                      ),
                    )
                    .map((r) => r.path),
                ),
            ),
          ],
        })),
      );
    });
    app.get("/api/sync", (_, res) =>
      res.json({
        ...sync.info(),
        conflicts: list()
          .filter((r) => r.status === "Conflict")
          .map((r) => r.path),
        jobs: all("SELECT * FROM jobs ORDER BY due"),
        events: all("SELECT * FROM audit ORDER BY id DESC LIMIT 20"),
      }),
    );
    app.post("/api/sync", (_, res) => res.json({ changed: sync.refresh() }));
    app.post("/api/page", (req, res) => res.json(save(req.body)));
    app.post("/api/preview", (req, res) => {
      const edit = spec.parse(req.body);
      const html = decorate(edit.path, output(source(edit.path), edit), {
        ...edit,
        lang: source(edit.path).data.lang,
      });
      const links = [...html.matchAll(/href="(\/[^"?#]*)/g)]
        .map((m) => m[1])
        .filter(
          (p) =>
            !p.startsWith("/assets/") &&
            !own(p) &&
            p !== edit.path &&
            !one("SELECT id FROM releases WHERE path=?", p),
        );
      const doc = parse(html);
      let missing = 0;
      const headings = [],
        alternates = [];
      walk(doc, (n) => {
        if (n.tagName === "img" && !attr(n, "alt")) missing++;
        if (/^h[1-6]$/.test(n.tagName)) {
          let text = "";
          walk(n, (c) => {
            if (c.nodeName === "#text") text += c.value;
          });
          headings.push(n.tagName + " · " + text.trim());
        }
        if (n.tagName === "link" && attr(n, "hreflang"))
          alternates.push(attr(n, "hreflang"));
        if (n.tagName === "a")
          n.attrs = n.attrs.filter((a) => a.name !== "href");
        if (n.tagName === "form") n.attrs.push({ name: "inert", value: "" });
        if (n.tagName === "script")
          n.attrs = n.attrs.filter((a) => a.name !== "src");
      });
      res.json({
        html: serialize(doc),
        links: [...new Set(links)],
        missing,
        duplicates: list()
          .filter(
            (r) =>
              r.path !== edit.path &&
              r.title.trim().toLowerCase() === edit.title.toLowerCase(),
          )
          .map((r) => r.path),
        headings,
        alternates,
      });
    });
    for (const action of [
      "publish",
      "unpublish",
      "schedule",
      "cancel",
      "archive",
      "restore",
      "approve",
    ]) {
      app.post("/api/" + action, async (req, res) => {
        const { path, version, due } = req.body;
        const doc = read(path);
        check(
          version && version === doc.version,
          "This draft changed. Reload first.",
          409,
        );
        if (action === "publish") {
          publish(path, version);
          await verifyRoute(path, version);
        } else
          s.transaction(() => {
            if (action === "approve") {
              check(
                doc.reference && doc.reference.stamp === req.body.stamp,
                "Source translation changed",
                409,
              );
              run(
                "INSERT OR REPLACE INTO approvals VALUES(?,?,?)",
                path,
                version,
                doc.reference.stamp,
              );
            } else if (action === "schedule") {
              ready(path, version);
              check(
                Number.isSafeInteger(due) && due > Date.now(),
                "Pick a future date",
              );
              run(
                "INSERT OR REPLACE INTO jobs VALUES(?,?,?,'Scheduled',NULL)",
                path,
                version,
                due,
              );
            } else if (action === "unpublish") {
              check(
                doc.live && req.body.live === doc.live,
                "Publication changed. Reload first.",
                409,
              );
              if (!own(path))
                check(
                  !one("SELECT 1 FROM redirects WHERE target=?", path),
                  "Remove incoming redirects first.",
                  409,
                );
              run("DELETE FROM releases WHERE path=?", path);
              run("DELETE FROM jobs WHERE path=?", path);
              run(
                "INSERT INTO publications VALUES(?,?,?,'unpublish')",
                path,
                doc.live,
                Date.now(),
              );
            } else if (action === "cancel")
              run("DELETE FROM jobs WHERE path=?", path);
            else if (action === "archive") {
              check(
                !doc.existing && !doc.live && !doc.job,
                "Only unscheduled, unpublished Studio pages can be archived.",
              );
              run(
                "INSERT OR REPLACE INTO archived VALUES(?,?)",
                path,
                Date.now(),
              );
            } else run("DELETE FROM archived WHERE path=?", path);
            s.audit("page." + action, path);
          });
        res.json(read(path));
      });
    }
  }
  const id =
    s.config.PUBLIC_SITE === "1" && s.config.CLARITY_ENABLED === "1"
      ? s.config.CLARITY_PROJECT_ID
      : null;
  check(!id || /^[a-z0-9]+$/i.test(id), "Invalid Clarity project ID");
  const consent = readFileSync(new URL("./consent.js", import.meta.url));
  const server = createServer((req, res) => {
    if (s.config.PUBLIC_SITE !== "1") res.setHeader("X-Robots-Tag", "noindex");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    const path = req.url.split("?")[0].replace(/\/+$/, "") || "/";
    if (!["GET", "HEAD"].includes(req.method))
      return original.emit("request", req, res);
    if (path.startsWith("/studio-media/")) return serveImage(path, res);
    if (path === "/studio-consent.js") {
      res.setHeader("Content-Type", "application/javascript");
      return res.end(consent);
    }
    if (path === "/sitemap.xml") {
      const live = published();
      const paths = new Set(Object.keys(pages));
      for (const r of live)
        if (r.noindex) paths.delete(r.path);
        else paths.add(r.path);
      res.setHeader("Content-Type", "application/xml");
      return res.end(
        sitemap()
          .replace(/<url>[\s\S]*?<\/url>/g, "")
          .replace(
            "</urlset>",
            [...paths]
              .map((p) => "<url><loc>" + origin + p + "</loc></url>")
              .join("") + "</urlset>",
          ),
      );
    }
    const alias =
      !own(path) && one("SELECT target FROM redirects WHERE path=?", path);
    if (alias) {
      res.writeHead(301, {
        Location: alias.target,
        "Cache-Control": "no-cache",
      });
      return res.end();
    }
    const live = one("SELECT id,html FROM releases WHERE path=?", path);
    if (live) res.setHeader("X-Studio-Release", String(live.id));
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
    const html = decorate(path, live?.html || render(path));
    res.end(
      tracking(
        html,
        /\/(contact|login|internal|private)(\/|$)/.test(path) ? null : id,
      ),
    );
  });
  return { server, mount, read, list, save, publish, tick, sync };
}
