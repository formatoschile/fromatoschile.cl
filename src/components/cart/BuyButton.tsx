"use client";

import { useBuyNowRedirect } from "@/components/cart/useBuyNowRedirect";
import { useToast } from "@/components/ui/Toast/ToastContext";
import { ANALYTICS_EVENTS, CHECKOUT_ROUTES, trackEvent } from "@/lib/analytics";
import type { AnalyticsLocation } from "@/lib/analytics";
import { classNames } from "@/lib/utils/classNames";

const CHECKOUT_ERROR_MESSAGE = "No pudimos iniciar el pago, intenta de nuevo";

interface BuyButtonProps {
  variantId: string;
  /** Where the button sits, reported with the checkout click. */
  location: AnalyticsLocation;
  className?: string;
  children?: React.ReactNode;
}

/**
 * Direct "buy now" button: sends the shopper straight to Shopify checkout for
 * the given variant through a cart permalink (no cart step, no server round
 * trip). Stops click propagation so it can sit inside a clickable card
 * without also triggering the card.
 */
export const BuyButton: React.FC<BuyButtonProps> = ({
  variantId,
  location,
  className,
  children = "Compra",
}) => {
  const { isRedirecting, redirectToCheckout } = useBuyNowRedirect();
  const { showToast } = useToast();

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    // A funnel step for GA4 only. Shopify reports the real InitiateCheckout
    // when checkout loads (tracking plan, section 2).
    trackEvent({
      event: ANALYTICS_EVENTS.checkoutClick,
      labels: { route: CHECKOUT_ROUTES.buyNow, location },
    });

    if (redirectToCheckout(variantId)) return;

    trackEvent({
      event: ANALYTICS_EVENTS.checkoutError,
      labels: {
        route: CHECKOUT_ROUTES.buyNow,
        location,
        error_reason: "invalid_variant_id",
      },
    });
    showToast({ message: CHECKOUT_ERROR_MESSAGE, variant: "error" });
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isRedirecting || !variantId}
      aria-label={isRedirecting ? "Redirigiendo a pago" : "Comprar ahora"}
      aria-busy={isRedirecting}
      className={classNames(
        "relative cursor-pointer transition-colors disabled:cursor-wait disabled:opacity-60",
        className
      )}
    >
      <span className={classNames({ invisible: isRedirecting })}>
        {children}
      </span>
      {isRedirecting && (
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="h-5 w-5 animate-spin rounded-full border-[1.5px] border-current border-t-transparent" />
        </span>
      )}
    </button>
  );
};
