import type { CheckoutRoute } from "./events";

/**
 * Query parameters the checkout buttons add to the checkout URL, so the GA4
 * checkout pixel (shopify/pixels/ga4-checkout.js) can report how long the
 * shopper waited from tap to checkout, on their own device and network.
 * Shopify keeps both through its redirects into /checkouts/…, and the pixel
 * strips every query string before sending a URL to GA4.
 *
 * Keep the names in sync with the pixel's TAP_PARAM / ROUTE_PARAM.
 */
export const CHECKOUT_TAP_PARAM = "fc_tap";
export const CHECKOUT_ROUTE_PARAM = "fc_route";

/** `url` with the tap time (epoch ms, device clock) and route added. */
export function withCheckoutTiming({
  url,
  route,
  tappedAt,
}: {
  url: string;
  route: CheckoutRoute;
  tappedAt: number;
}): string {
  const timed = new URL(url);
  timed.searchParams.set(CHECKOUT_TAP_PARAM, String(Math.round(tappedAt)));
  timed.searchParams.set(CHECKOUT_ROUTE_PARAM, route);

  return timed.toString();
}
