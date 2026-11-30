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

/**
 * A `srcset` of the same Shopify image at each of `widths` (px), with width
 * descriptors. The browser picks the smallest candidate that covers
 * `sizes` x device density, so the largest entry is the cap on what any
 * screen downloads.
 */
export function getShopifySrcSet({
  src,
  widths,
}: {
  src: string;
  widths: readonly number[];
}): string {
  return widths
    .map((width) => `${getShopifyImageUrl({ src, width })} ${width}w`)
    .join(", ");
}
