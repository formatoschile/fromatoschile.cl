/**
 * Builds a resized (and optionally top-cropped) Shopify CDN image URL.
 * cdn.shopify.com resizes and crops on request, and serves WebP to browsers
 * that accept it.
 */
export function getShopifyImageUrl({
  src,
  width,
  cropAspectRatio,
}: {
  src: string;
  width: number;
  /** width / height of a top-anchored crop; omit to keep the whole image. */
  cropAspectRatio?: number;
}): string {
  const url = new URL(src);
  url.searchParams.set("width", String(width));

  if (cropAspectRatio) {
    url.searchParams.set("height", String(Math.round(width / cropAspectRatio)));
    url.searchParams.set("crop", "top");
  }

  return url.toString();
}
