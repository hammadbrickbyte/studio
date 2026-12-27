import { z } from "zod";
import { check, clean } from "./store.js";
import { imagePath } from "./media.js";
import { media } from "./catalog.js";
export const link = z
  .string()
  .max(1600)
  .refine(
    (v) =>
      /^(?:https?:\/\/[^/]|mailto:|tel:|\/(?!\/)|#|\?)/i.test(v) &&
      !/[\s\\<>\u0000-\u001f]/.test(v),
    "Use an internal path, anchor or valid web, email or telephone link",
  );
const text = z.string().max(16000);
const section = z.discriminatedUnion("kind", [
  ...["Heading", "Paragraph", "Quote", "List"].map((kind) =>
    z.object({ kind: z.literal(kind), text }),
  ),
  z.object({ kind: z.literal("FAQ"), text, answer: text }),
  z.object({ kind: z.literal("CTA"), text, url: link }),
  z.object({
    kind: z.literal("Image"),
    size: z.enum(["original", "compact", "wide"]).default("original"),
    text: text.trim().min(1),
    url: z
      .string()
      .refine(
        (v) => media.some((m) => m.url === v),
        "Select an existing WebP image",
      ),
  }),
]);
export const pathSchema = z
  .string()
  .max(220)
  .regex(
    /^\/(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)*)?$/,
    "Use lowercase URL segments separated by single hyphens",
  );
export const spec = z.object({
  path: pathSchema,
  title: z.string().trim().min(1).max(300),
  desc: z.string().max(1500),
  html: z.string().max(100000).transform(clean),
  fields: z.array(text).max(2000),
  version: z.number().int(),
  source: z.string(),
  attributes: z.array(text).max(2000).optional(),
  sections: z.array(section).max(100).default([]),
  type: z
    .enum(["Standard", "Guide", "Service", "Landing", "Case study", "Policy"])
    .default("Standard"),
  group: z
    .string()
    .max(220)
    .regex(/^[a-z0-9/-]*$/)
    .default(""),
  nav: z.boolean().default(false),
  noindex: z.boolean().default(false),
  social: z.string().max(300).default(""),
});
export function validate(edit, data) {
  check(
    data.source === edit.source && data.fields.length === edit.fields.length,
    "Source changed. Review changes before saving.",
    409,
  );
  edit.attributes ??= data.attributes;
  check(
    edit.attributes.length === data.attributes.length,
    "Invalid attributes",
  );
  edit.attributes.forEach((v, i) => {
    if (data.attrLabels[i] === "Link" && v !== data.attributes[i])
      link.parse(v);
  });
}
export const esc = (t) =>
  t
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export function blocks(sections = []) {
  return sections
    .map((b) => {
      const t = esc(b.text),
        u = esc(b.kind === "Image" ? imagePath(b.url, b.size) : b.url || "");
      switch (b.kind) {
        case "Heading":
          return "<h2>" + t + "</h2>";
        case "Paragraph":
          return "<p>" + t + "</p>";
        case "Quote":
          return "<blockquote>" + t + "</blockquote>";
        case "List":
          return (
            "<ul>" +
            t
              .split("\n")
              .map((x) => "<li>" + x + "</li>")
              .join("") +
            "</ul>"
          );
        case "FAQ":
          return (
            "<details><summary>" +
            t +
            "</summary><p>" +
            esc(b.answer) +
            "</p></details>"
          );
        case "CTA":
          return '<a class="button" href="' + u + '">' + t + "</a>";
        case "Image":
          return (
            '<img loading="lazy" style="max-width:100%;height:auto" src="' +
            u +
            '" alt="' +
            t +
            '">'
          );
      }
    })
    .join("");
}
