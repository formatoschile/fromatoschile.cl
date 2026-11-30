import { getShopifySrcSet } from "@/lib/shopify/imageUrl";
import type { Image as ShopifyImageData } from "@/lib/shopify/types";

// The sheet is at most 40rem wide, so no screen needs more than 2x of that
// (1280px). Phones stop even lower, at 828px: past 2x density the extra pixels
// aren't visible (a 390px-wide 3x phone would otherwise fetch 1200px, ~220 KB,
// on the very resource that decides LCP).
//
// A `srcset` alone can't express "cap the density": the browser multiplies the
// layout width by the device pixel ratio, and a 358px sheet at 3x asks for
// 1074px. Phones therefore get their own candidate list through a media query,
// and its largest entry is the cap.
const PHONE_WIDTHS = [480, 640, 750, 828] as const;
const DESKTOP_WIDTHS = [640, 828, 1080, 1280] as const;
const PHONE_MEDIA = "(max-width: 639px)";
// Sheet width: viewport minus the page inset (--inset-x, 1rem a side on phones,
// 3rem from 640px) and the viewer's own padding (px-4 / sm:px-8), up to 40rem.
const PHONE_SIZES = "calc(100vw - 4rem)";
// From 1024px the sheet sits in the product page's `lg:basis-4/6` column
// (flex, gap-8, so about (content width - 2rem) x 2/3) minus the viewer's
// padding (4rem); the page inset is 6rem a side, 10rem from 80rem. Capped at
// 40rem, which is what the sheet reaches on wide screens.
const DESKTOP_SIZES = [
  "(min-width: 80rem) min(calc((100vw - 22rem) * 2 / 3 - 4rem), 40rem)",
  "(min-width: 64rem) min(calc((100vw - 14rem) * 2 / 3 - 4rem), 40rem)",
  "min(calc(100vw - 10rem), 40rem)",
].join(", ");

interface PlaceholderPictureProps {
  image: ShopifyImageData;
  alt: string;
}

/**
 * The preview's page-1 image, straight from Shopify's CDN (the Next image
 * optimizer adds a slow first request), eager and high priority because it is
 * the page's LCP. Sizes: see the constants above.
 */
export const PlaceholderPicture: React.FC<PlaceholderPictureProps> = ({
  image,
  alt,
}) => {
  return (
    <picture>
      <source
        media={PHONE_MEDIA}
        srcSet={getShopifySrcSet({ src: image.url, widths: PHONE_WIDTHS })}
        sizes={PHONE_SIZES}
      />
      {/* oxlint-disable-next-line nextjs/no-img-element -- art-directed srcset on Shopify's CDN, deliberately not the Next optimizer */}
      <img
        src={image.url}
        srcSet={getShopifySrcSet({ src: image.url, widths: DESKTOP_WIDTHS })}
        sizes={DESKTOP_SIZES}
        width={image.width}
        height={image.height}
        alt={alt}
        loading="eager"
        fetchPriority="high"
        decoding="async"
        className="relative h-full w-full object-contain"
      />
    </picture>
  );
};
