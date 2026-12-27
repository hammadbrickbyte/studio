import { pages, render } from "../.site/src/pages.mjs";
import { revision } from "./sync.js";
import { hash } from "./store.js";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { imageSize } from "image-size";

import { stageCatalog, tables } from "./manifest.js";
export { typeFor, locales } from "./manifest.js";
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
let cache;
export function catalog(s, source) {
  const { db, one } = s;
  tables(db);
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
    return stageCatalog(s, rows, revision);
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
