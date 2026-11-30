import { DocumentTextIcon } from "@heroicons/react/24/outline";
import Image from "next/image";

import { getShopifyImageUrl } from "@/lib/shopify/imageUrl";
import type { Image as ShopifyImage } from "@/lib/shopify/types";

import { NearViewport } from "./NearViewport";

// Card widths in the catalog grids (1 → 2 → 4 columns).
const THUMBNAIL_SIZES =
  "(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw";

// Matches the `aspect-[4/3]` frame below.
const THUMBNAIL_ASPECT_RATIO = 4 / 3;

interface DocumentThumbnailProps {
  image: ShopifyImage | null;
  /** Load at once with high priority — for cards in the first row. */
  isPriority?: boolean;
  /** `fetchPriority="high"`: just the first visible card. */
  hasHighFetchPriority?: boolean;
}

/**
 * Top of the document's first page, from the product's featured image (the
 * preview thumbnail generated from its watermarked PDF). Falls back to a
 * static document icon while a product has no thumbnail yet.
 *
 * Shopify's CDN first crops the page to the card's 4:3 window, then Next's
 * optimizer converts that to AVIF — about half the bytes of optimizing the
 * whole page.
 *
 * First-row thumbnails (`isPriority`) are rendered at once. The rest only once
 * near the viewport (NearViewport), so they don't compete with the first row
 * for bandwidth; the card and its link are in the HTML either way. Only one
 * thumbnail asks for `fetchPriority="high"` (`hasHighFetchPriority`): on a
 * 1-column phone the other first-row cards are below the fold.
 */
export const DocumentThumbnail: React.FC<DocumentThumbnailProps> = ({
  image,
  isPriority = false,
  hasHighFetchPriority = false,
}) => {
  const thumbnail = image ? (
    <Image
      src={getShopifyImageUrl({
        src: image.url,
        width: image.width,
        cropAspectRatio: THUMBNAIL_ASPECT_RATIO,
      })}
      // Decorative: the card's title sits right below, in the same link.
      alt=""
      fill
      sizes={THUMBNAIL_SIZES}
      // Eager even when not a priority: NearViewport already holds it back
      // until it's close, so native lazy-loading would only add its own
      // (wider, on slow connections) threshold.
      loading="eager"
      fetchPriority={hasHighFetchPriority ? "high" : "auto"}
      className="object-cover object-top"
    />
  ) : null;

  return (
    <div className="relative mt-2 aspect-[4/3] overflow-hidden rounded-md border border-neutral-200 bg-white">
      {thumbnail && isPriority ? thumbnail : null}
      {thumbnail && !isPriority ? (
        <NearViewport className="absolute inset-0">{thumbnail}</NearViewport>
      ) : null}
      {!thumbnail ? (
        <div className="bg-mist flex h-full items-center justify-center">
          <DocumentTextIcon
            aria-hidden="true"
            className="h-12 w-12 text-neutral-300"
          />
        </div>
      ) : null}
    </div>
  );
};
