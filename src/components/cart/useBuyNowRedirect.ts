"use client";

import { useEffect, useState } from "react";
import { preconnect } from "react-dom";

import {
  CHECKOUT_ROUTES,
  waitForGtm,
  withCheckoutTiming,
} from "@/lib/analytics";
import { readCampaignAttributes } from "@/lib/attribution/captureLanding";
import { buildCartPermalink } from "@/lib/shopify/cartPermalink";
import { SHOPIFY_CHECKOUT_ORIGIN } from "@/lib/utils/constants";

interface UseBuyNowRedirectResult {
  isRedirecting: boolean;
  /** Sends the browser to checkout for `variantId`; false if it couldn't. */
  redirectToCheckout: (variantId: string) => boolean;
}

/**
 * "Buy now" without a server round trip: navigates straight to a Shopify cart
 * permalink (src/lib/shopify/cartPermalink.ts) carrying the visitor's
 * campaign attributes, the same ones `cartCreate` used to get.
 */
export function useBuyNowRedirect(): UseBuyNowRedirectResult {
  const [isRedirecting, setIsRedirecting] = useState(false);

  // Warm up DNS/TLS to checkout before the click.
  preconnect(SHOPIFY_CHECKOUT_ORIGIN);

  // Coming back from checkout with the browser's back button can restore this
  // page from the bfcache with the spinner still showing. This resets it.
  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setIsRedirecting(false);
      }
    };

    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, []);

  const redirectToCheckout = (variantId: string): boolean => {
    const tappedAt = Date.now();
    const permalink = buildCartPermalink({
      checkoutOrigin: SHOPIFY_CHECKOUT_ORIGIN,
      variantId,
      attributes: readCampaignAttributes(),
    });
    if (!permalink) return false;

    // Lets the checkout pixel report the tap-to-checkout wait to GA4.
    const url = withCheckoutTiming({
      url: permalink,
      route: CHECKOUT_ROUTES.buyNow,
      tappedAt,
    });

    setIsRedirecting(true);
    // The funnel click was just pushed. If Tag Manager hasn't arrived yet,
    // give it up to a second to send it before the page goes (it resolves at
    // once when GTM is running or unused).
    void waitForGtm().then(() => window.location.assign(url));
    return true;
  };

  return { isRedirecting, redirectToCheckout };
}
