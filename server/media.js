import sharp from "sharp";
import { media } from "./catalog.js";

// Only known public files from the pinned checkout can enter the transformer.
// Coalesce requests for the same size and bound both work and retained buffers.
const variants = new Map(),
  inFlight = new Map();
export function imagePath(url, size) {
  return size === "compact" || size === "wide"
    ? "/studio-media/" + size + "/" + url.slice(8)
    : url;
}
const variantsByPath = new Map(
  media.flatMap((m) =>
    ["compact", "wide"].map((size) => [imagePath(m.url, size), { ...m, size }]),
  ),
);
export async function serveImage(path, res) {
  const item = variantsByPath.get(path);
  if (!item) {
    res.writeHead(404);
    res.end();
    return;
  }
  try {
    if (!variants.has(path) && !inFlight.has(path)) {
      if (inFlight.size >= 8) {
        res.writeHead(503, { "Retry-After": "2" });
        res.end();
        return;
      }
      const wide = item.size === "wide";
      const task = sharp(".site" + item.url, { limitInputPixels: 40000000 })
        .resize(wide ? 1200 : 800, wide ? 675 : undefined, {
          fit: wide ? "cover" : "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 78 })
        .toBuffer()
        .then((buf) => {
          if (variants.size >= 32)
            variants.delete(variants.keys().next().value);
          variants.set(path, buf);
          return buf;
        })
        .finally(() => inFlight.delete(path));
      inFlight.set(path, task);
    }
    const body = variants.get(path) || (await inFlight.get(path));
    res.writeHead(200, {
      "Content-Type": "image/webp",
      "Content-Length": body.length,
      "Cache-Control": "public,max-age=86400",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(body);
  } catch {
    res.writeHead(500);
    res.end();
  }
}
