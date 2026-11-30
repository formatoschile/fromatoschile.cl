import { getImageBlurDataUrl } from "@/lib/shopify/imageBlur";
import type { Image as ShopifyImageData } from "@/lib/shopify/types";

interface PlaceholderBackdropProps {
  image: ShopifyImageData;
}

/**
 * Server component: a ~24px version of the placeholder, blurred and sized
 * exactly like it (same `object-contain` box), so it reads as the page while
 * the real image downloads and never leaves blurred bands around it. Render
 * it inside `<Suspense fallback={null}>` and pass it to PdfViewer: the fetch
 * (cached, 1s timeout) then can't hold up the page's HTML, and a failure just
 * renders nothing.
 */
export const PlaceholderBackdrop: React.FC<PlaceholderBackdropProps> = async ({
  image,
}) => {
  const dataUrl = await getImageBlurDataUrl({ src: image.url });
  if (!dataUrl) return null;

  return (
    // oxlint-disable-next-line nextjs/no-img-element -- inline data URL, nothing for the Next optimizer to do
    <img
      src={dataUrl}
      alt=""
      aria-hidden="true"
      width={image.width}
      height={image.height}
      className="absolute inset-0 h-full w-full object-contain blur-lg"
    />
  );
};
