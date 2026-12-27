import { DatabaseSync, backup } from "node:sqlite";
import { closeSync, openSync } from "node:fs";
import { check } from "../server/store.js";
export async function snapshot(input, output) {
  const source = new DatabaseSync(input, { readOnly: true });
  try {
    check(
      source.prepare("PRAGMA integrity_check").get().integrity_check === "ok",
      "Source integrity check failed",
    );
    closeSync(openSync(output, "wx", 0o600));
    await backup(source, output);
    const copy = new DatabaseSync(output, { readOnly: true });
    try {
      check(
        copy.prepare("PRAGMA integrity_check").get().integrity_check === "ok" &&
          !copy.prepare("PRAGMA foreign_key_check").get(),
        "Invalid backup",
      );
    } finally {
      copy.close();
    }
  } finally {
    source.close();
  }
}
if (import.meta.main) {
  const [input, output] = process.argv.slice(2);
  check(
    input && output,
    "Usage: node scripts/snapshot.mjs INPUT.sqlite NEW.sqlite",
  );
  await snapshot(input, output);
  console.log("Snapshot verified.");
}
