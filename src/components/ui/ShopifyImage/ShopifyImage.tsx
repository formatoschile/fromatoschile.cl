"use client";

import Image from "next/image";
import type { ImageLoaderProps, ImageProps } from "next/image";

import { getShopifyImageUrl } from "@/lib/shopify/imageUrl";

interface ShopifyImageProps extends Omit<ImageProps, "loader" | "src"> {
  src: string;
}

/**
 * `next/image` for cdn.shopify.com images, resized by Shopify's CDN instead
 * of Next's image optimizer. Use it where the first view matters more than
 * bytes: the optimizer serves smaller AVIF files but takes ~1s on the first
 * request for each image and size. A client component because `loader` is a
 * function.
 */
export const ShopifyImage: React.FC<ShopifyImageProps> = (props) => {
  return <Image {...props} loader={shopifyLoader} />;
};

function shopifyLoader({ src, width }: ImageLoaderProps): string {
  return getShopifyImageUrl({ src, width });
}
