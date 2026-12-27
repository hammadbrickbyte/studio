import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
const git = (...args) => execFileSync("git", args, { stdio: "inherit" });
if (!existsSync(".site/src/pages.mjs")) {
  git(
    "clone",
    "--depth",
    "1",
    "https://github.com/hammadbrickbyte/aurelium.git",
    ".site",
  );
} else if (!process.argv.includes("--ensure")) {
  git("-C", ".site", "pull", "--ff-only");
  console.log("Restart Studio to load the updated templates.");
}
git("-C", ".site", "rev-parse", "HEAD");
