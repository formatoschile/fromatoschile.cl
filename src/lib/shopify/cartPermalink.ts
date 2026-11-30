import type { CartAttribute } from "@/lib/attribution/landing";

const VARIANT_GID_PREFIX = "gid://shopify/ProductVariant/";

/**
 * A Shopify cart permalink: a plain URL on the checkout domain that creates
 * a one-item cart and redirects straight into checkout.
 *
 * "Buy now" uses it instead of a `cartCreate` server action. With the server
 * action, the browser waited for a Vercel round trip (and any cold start) plus
 * Shopify's mutation, ~0.7s warm, before it could even start loading checkout.
 * The permalink starts navigating on click, and Shopify does the same single
 * redirect into checkout either way.
 *
 * `attributes` become cart attributes, and so order attributes, exactly as
 * with `cartCreate`. Returns null when `variantId` is not a variant GID.
 */
export function buildCartPermalink({
  checkoutOrigin,
  variantId,
  quantity = 1,
  attributes = [],
}: {
  checkoutOrigin: string;
  variantId: string;
  quantity?: number;
  attributes?: CartAttribute[];
}): string | null {
  const numericId = variantNumericId(variantId);
  if (!numericId) return null;

  const url = new URL(`/cart/${numericId}:${quantity}`, checkoutOrigin);
  for (const { key, value } of attributes) {
    url.searchParams.append(`attributes[${key}]`, value);
  }

  return url.toString();
}

function variantNumericId(variantId: string): string | null {
  if (!variantId.startsWith(VARIANT_GID_PREFIX)) return null;

  const id = variantId.slice(VARIANT_GID_PREFIX.length);
  return /^\d+$/.test(id) ? id : null;
}
