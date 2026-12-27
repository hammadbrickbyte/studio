import { server as original } from "../.site/server.mjs";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { pages, render, origin, sitemap } from "../.site/src/pages.mjs";
import { serveImage } from "./media.js";
import { check } from "./store.js";
function tracking(html, id) {
  if (!id) return html;
  return html.replace(
    "</body>",
    '<script defer src="/studio-consent.js" data-project="' +
      id +
      '"></script></body>',
  );
}
export function website(s, published, decorate) {
  const { one } = s,
    own = (path) => Object.hasOwn(pages, path);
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
  return server;
}
