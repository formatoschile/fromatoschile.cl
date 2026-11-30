import { cacheLife } from "next/cache";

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
 * blurred backdrop while the real image downloads. Never throws and never
 * takes more than ~1s: null means "render without it".
 *
 * Cached for days on success. A failure is cached for minutes only, and that
 * short lifetime also propagates to whatever prerenders with it, so one CDN
 * hiccup (e.g. a cold width=24 variant during a parallel build) doesn't leave
 * the product page without its backdrop for a day. Keyed by the image URL
 * (it carries `?v=`), so it needs no tag.
 */
export async function getImageBlurDataUrl({
  src,
}: {
  src: string;
}): Promise<string | null> {
  "use cache";

  const dataUrl = await fetchImageBlurDataUrl({ src });
  if (!dataUrl) {
    cacheLife("minutes");
    return null;
  }

  cacheLife("days");
  return dataUrl;
}

async function fetchImageBlurDataUrl({
  src,
}: {
  src: string;
}): Promise<string | null> {
  try {
    const response = await fetch(
      getShopifyImageUrl({ src, width: BLUR_WIDTH_PX }),
      {
        headers: { Accept: "image/webp,image/*" },
        signal: AbortSignal.timeout(BLUR_FETCH_TIMEOUT_MS),
      }
    );
    if (!response.ok) return null;

    return toImageDataUrl({
      bytes: await response.arrayBuffer(),
      contentType: response.headers.get("content-type"),
    });
  } catch {
    return null;
  }
}
