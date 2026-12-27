// Only private draft content crosses the workspace boundary.
import { DatabaseSync } from "node:sqlite";
import { writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { check, createStore, draft } from "../server/store.js";
import { pageService } from "../server/pages.js";
import { spec, pathSchema } from "../server/content.js";

export function exportCopy(dir, type, id, file) {
  const db = new DatabaseSync(join(dir, "demo.sqlite"), { readOnly: true });
  try {
    check(["page", "draft"].includes(type), "Choose page or draft");
    const data =
      type === "page"
        ? spec.parse(
            JSON.parse(
              db
                .prepare(
                  "SELECT data FROM revisions WHERE path=? ORDER BY id DESC LIMIT 1",
                )
                .get(pathSchema.parse(id))?.data || "null",
            ),
          )
        : draft.parse(
            db.prepare("SELECT title,html FROM drafts WHERE id=?").get(id),
          );
    writeFileSync(file, JSON.stringify({ type, data }, null, 2), {
      flag: "wx",
      mode: 0o600,
    });
  } finally {
    db.close();
  }
}
export function importCopy(env, file) {
  check(
    env.ADMIN_PASSWORD && !env.MEMORY,
    "Set up the private destination first.",
  );
  const { type, data } = JSON.parse(readFileSync(file, "utf8"));
  check(["page", "draft"].includes(type), "Unknown format");
  const s = createStore(env);
  try {
    if (type === "draft") return s.save(draft.parse(data)).id;
    const edit = spec.parse(data),
      site = pageService(s);
    check(
      !site.read(edit.path).version,
      "Destination has revisions. Compare manually instead.",
    );
    check(
      !edit.attributes?.length ||
        edit.attributes.length === site.read(edit.path).attributes.length,
      "Check source revision",
    );
    return site.save({ ...edit, version: 0 }).version;
  } finally {
    s.db.close();
  }
}
if (import.meta.main) {
  const [mode, type, id, file] = process.argv.slice(2);
  if (mode === "export")
    exportCopy(process.env.DEMO_DATA || "data", type, id, file);
  else if (mode === "import" && id === "--reviewed")
    console.log("Private draft saved", importCopy(process.env, type));
  else
    throw Error(
      "Use export page /path FILE, export draft ID FILE or import FILE --reviewed",
    );
}
