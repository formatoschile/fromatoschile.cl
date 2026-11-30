import { cacheLife, cacheTag } from "next/cache";

import { TAGS } from "@/lib/utils/constants";

import { getShopifyImageUrl } from "./imageUrl";

// Wide enough to read as the page once upscaled and blurred, small enough
// (~300 bytes) to inline in the HTML.
const BLUR_WIDTH_PX = 24;
const BLUR_FETCH_TIMEOUT_MS = 1000;

/**
 * Turns image bytes into a `data:` URL. Null when the response isn't an
 * image or is empty, so a CDN error page never ends up as a background.
 */
export function toImageDataUrl({
  bytes,
  contentType,
}: {
  bytes: ArrayBuffer;
  contentType: string | null;
}): string | null {
  const mimeType = contentType?.split(";")[0]?.trim();
  if (!mimeType?.startsWith("image/") || bytes.byteLength === 0) return null;

  return `data:${mimeType};base64,${Buffer.from(bytes).toString("base64")}`;
}

/**
 * A tiny (~24px wide) version of a Shopify image as a `data:` URL, for a
 * blurred backdrop while the real image downloads. Cached for days. Never
 * throws and never takes more than ~1s: null means "render without it".
 */
export async function getImageBlurDataUrl(src: string): Promise<string | null> {
  try {
    return await fetchImageBlurDataUrl(src);
  } catch {
    return null;
  }
}

// Throws on failure on purpose: a throw inside `use cache` is not cached, so
// one CDN hiccup doesn't leave the page without a preview for days.
async function fetchImageBlurDataUrl(src: string): Promise<string> {
  "use cache";
  cacheTag(TAGS.products);
  cacheLife("days");

  const response = await fetch(
    getShopifyImageUrl({ src, width: BLUR_WIDTH_PX }),
    {
      headers: { Accept: "image/webp,image/*" },
      signal: AbortSignal.timeout(BLUR_FETCH_TIMEOUT_MS),
    }
  );
  if (!response.ok) throw new Error(`Blur preview HTTP ${response.status}`);

  const dataUrl = toImageDataUrl({
    bytes: await response.arrayBuffer(),
    contentType: response.headers.get("content-type"),
  });
  if (!dataUrl) throw new Error("Blur preview is not an image");

  return dataUrl;
}
