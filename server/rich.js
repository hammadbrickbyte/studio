import { parseFragment } from "parse5";
import { z } from "zod";
export const tags =
  "p strong b em i u s ul ol li a blockquote h1 h2 h3 pre code br hr".split(
    " ",
  );
const tag = z.enum(tags);
const target = z
  .string()
  .max(1600)
  .refine(
    (v) =>
      /^(?:https?:\/\/[^/]|mailto:|\/(?!\/)|[#?])/i.test(v) &&
      !/[\s\\<>\u0000-\u001f]/.test(v),
    "Use a safe link with an explicit scheme, slash or anchor",
  );
const escape = (value) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export function richDocument(cleaned) {
  function read(node, depth) {
    if (depth > 48)
      throw Object.assign(Error("Simplify deeply nested text before saving."), {
        public: true,
        status: 400,
      });
    if (node.nodeName === "#text") return node.value;
    const type = tag.parse(node.tagName);
    const href =
      type === "a" && node.attrs.find((a) => a.name === "href")?.value;
    return {
      type,
      ...(href ? { href: target.parse(href) } : {}),
      content: node.childNodes.map((child) => read(child, depth + 1)),
    };
  }
  return {
    version: 1,
    content: parseFragment(cleaned).childNodes.map((n) => read(n, 1)),
  };
}
export function renderRich(doc) {
  function render(node) {
    if (typeof node === "string") return escape(node);
    const type = tag.parse(node.type);
    if (type === "br" || type === "hr") return "<" + type + ">";
    const attrs =
      type === "a" && node.href
        ? ' href="' + escape(target.parse(node.href)) + '"'
        : "";
    return (
      "<" +
      type +
      attrs +
      ">" +
      node.content.map(render).join("") +
      "</" +
      type +
      ">"
    );
  }
  return doc.content.map(render).join("");
}
// Derive the tree from the sanitized editor submission, ignoring client-provided trees.
export function structured(data) {
  const rich = richDocument(data.html);
  return { ...data, rich, html: renderRich(rich) };
}
