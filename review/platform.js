import { tags } from "../server/rich.js";
import { sha256 } from "@noble/hashes/sha2.js";
import DOMPurify from "dompurify";
import { z } from "zod";
import { tables } from "../server/manifest.js";
export { typeFor } from "../server/manifest.js";
const encode = (bytes) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
export const token = () => encode(crypto.getRandomValues(new Uint8Array(32)));
export const hash = (v) => encode(sha256(new TextEncoder().encode(v)));
export function check(ok, message, status = 400) {
  if (!ok) throw Object.assign(Error(message), { status });
}
export const clean = (html) =>
  DOMPurify.sanitize(html, {
    ALLOWED_TAGS: tags,
    ALLOWED_ATTR: ["href"],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    ALLOWED_URI_REGEXP: /^(?:https?:\/\/|mailto:|\/(?!\/)|[#?])/i,
  });
export const draft = z.object({
  title: z.string().trim().min(1).max(180),
  html: z.string().max(100000).transform(clean),
});
export const pages = {},
  media = [],
  origin = "https://aureliumstudio.com";
let edition, index;
export async function loadEdition() {
  const response = await fetch("/edition.bin");
  check(response.ok, "Unable to load website files. Refresh to retry.");
  edition = await new Response(
    response.body.pipeThrough(new DecompressionStream("gzip")),
  ).json();
  index = new Map(edition.index);
  media.push(...edition.media);
  for (const [path, row] of index)
    pages[path] = { ...row, slug: row.group.slice(1) };
}
export function render(path) {
  return edition.templates[path];
}
export function catalog(s) {
  tables(s.db);
  return {
    index,
    removed: [],
    revision: edition.info.revision,
    info: () => edition.info,
    refresh() {
      for (const [p, row] of index)
        check(
          hash(render(p)) === row.digest,
          "Reload the original website snapshot",
        );
      return false;
    },
  };
}
export function imagePath(url, size) {
  return size === "original"
    ? url
    : "/studio-media/" + size + "/" + url.slice(8);
}
export const website = () => ({ listening: false });
export function serveImage() {
  throw Error("Use prebuilt media");
}
export class Webhook {
  constructor() {
    throw Error("No webhooks in review mode");
  }
}
