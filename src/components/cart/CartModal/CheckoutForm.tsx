"use client";

import {
  ANALYTICS_EVENTS,
  CHECKOUT_ROUTES,
  LOCATIONS,
  loadGtmNow,
  trackEvent,
} from "@/lib/analytics";

import { redirectToCheckout } from "../actions";

import { CheckoutButton } from "./CheckoutButton";
import { useCheckoutRedirect } from "./useCheckoutRedirect";

export const CheckoutForm: React.FC = () => {
  const { isRedirecting, handleCheckoutSubmit } = useCheckoutRedirect();

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    // A funnel step for GA4 only. Shopify reports the real InitiateCheckout
    // when checkout loads (tracking plan, section 2).
    trackEvent({
      event: ANALYTICS_EVENTS.checkoutClick,
      labels: { route: CHECKOUT_ROUTES.cart, location: LOCATIONS.cart },
    });
    // Start Tag Manager now if it hasn't: the page is about to leave.
    loadGtmNow();
    handleCheckoutSubmit(event);
  };

  return (
    <form action={redirectToCheckout} onSubmit={handleSubmit}>
      <CheckoutButton isRedirecting={isRedirecting} />
    </form>
  );
};
