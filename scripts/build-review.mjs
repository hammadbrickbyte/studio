import { build } from "vite";
import { resolve } from "node:path";
import { cpSync, writeFileSync, mkdirSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { create } from "../server/index.js";
import { media } from "../server/catalog.js";
import { imagePath, serveImage } from "../server/media.js";
import { render, pages } from "../.site/src/pages.mjs";
const outDir = "review-dist";
const replace = new Set([
  "./store.js",
  "./website.js",
  "./catalog.js",
  "./media.js",
  "../.site/src/pages.mjs",
  "svix",
]);
await build({
  mode: "review",
  build: { outDir, assetsDir: "studio-ui" },
  plugins: [
    {
      name: "review-platform",
      enforce: "pre",
      resolveId(id, importer) {
        if (importer?.includes("/server/") && replace.has(id))
          return resolve("review/platform.js");
      },
    },
  ],
});
// Only render the public checkout. Never read the operator's configuration or DB.
const { s, site } = create({ MEMORY: true });
const edition = {
  index: [...site.sync.index],
  info: site.sync.info(),
  media,
  templates: Object.fromEntries(Object.keys(pages).map((p) => [p, render(p)])),
};
s.db.close();
writeFileSync(outDir + "/edition.bin", gzipSync(JSON.stringify(edition)));
cpSync(".site/assets", outDir + "/assets", {
  recursive: true,
  filter: (p) => !p.endsWith(".js"),
});
for (const size of ["compact", "wide"]) {
  mkdirSync(outDir + "/studio-media/" + size, { recursive: true });
  for (const m of media) {
    const path = imagePath(m.url, size);
    await serveImage(path, {
      writeHead(status) {
        if (status !== 200) throw Error(path);
      },
      end(buf) {
        writeFileSync(outDir + path, buf);
      },
    });
  }
}
