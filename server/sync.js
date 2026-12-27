// Change only through a reviewed Studio commit. Never pull a moving branch at startup.
import { existsSync, renameSync, mkdirSync, rmdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
export const revision = "1a40578a94f4c4ed811052852eec9c71df9f162c";
const remote = "https://github.com/hammadbrickbyte/aurelium.git";
function run(cmd, args, cwd) {
  const { PATH, HOME, GIT_SSL_CAINFO, HTTPS_PROXY, NO_PROXY, SSL_CERT_FILE } =
    process.env;
  return execFileSync(cmd, args, {
    cwd,
    encoding: "utf8",
    env: {
      PATH,
      HOME,
      GIT_SSL_CAINFO,
      HTTPS_PROXY,
      NO_PROXY,
      SSL_CERT_FILE,
      GIT_TERMINAL_PROMPT: "0",
    },
  }).trim();
}
function trusted(dir) {
  const git = (...args) => run("git", ["-C", dir, ...args]);
  return (
    git("rev-parse", "HEAD") === revision &&
    !git("status", "--porcelain", "--untracked-files=normal") &&
    git("remote", "get-url", "origin") === remote
  );
}
if (import.meta.main) {
  mkdirSync(".sync-lock");
  try {
    if (!existsSync(".site") || !trusted(".site")) {
      if (
        process.argv.includes("--check") ||
        (existsSync(".site") && process.argv.includes("--ensure"))
      )
        throw Error(
          "Aurelium checkout differs from the reviewed pin. Stop Studio, inspect changes and run npm run site:sync",
        );
      const dir = ".site-stage-" + Date.now();
      run("git", ["clone", "--no-checkout", "--depth=1", remote, dir]);
      run("git", ["-C", dir, "fetch", "--depth=1", "origin", revision]);
      run("git", ["-C", dir, "checkout", "--detach", revision]);
      if (!trusted(dir)) throw Error("Source verification failed");
      run(process.execPath, ["--test", "tests/site.test.mjs"], dir);
      const backup = ".site-backup-" + Date.now();
      if (existsSync(".site")) renameSync(".site", backup);
      try {
        renameSync(dir, ".site");
      } catch (e) {
        if (existsSync(backup)) renameSync(backup, ".site");
        throw e;
      }
      console.log(
        "Restart Studio to activate the validated checkout.",
        existsSync(backup) ? backup : "",
      );
    }
    console.log("Reviewed Aurelium revision", revision);
  } finally {
    rmdirSync(".sync-lock");
  }
}
