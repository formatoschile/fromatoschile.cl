declare global {
  interface Window {
    /** Set by the inline GTM loader (./gtm.ts); undefined if GTM isn't used or failed to load. */
    fcLoadGtm?: () => void;
    /** Created by gtm.js when it runs. */
    google_tag_manager?: Record<string, unknown>;
  }
}

/**
 * The dataLayer event `waitForGtm` pushes, only to get GTM's `eventCallback`.
 * Its name must match none of the container's trigger patterns: `^fc_.*`
 * (forwarded to GA4 with whatever labels the previous push left in GTM's data
 * model) and the ecommerce events. GTM still calls `eventCallback` once it has
 * processed an event no tag fires on. Checked in gtmReady.test.ts.
 */
export const GTM_FLUSH_EVENT = "gtm_flush";

/** Longest the site ever waits for Tag Manager before moving on. */
export const GTM_FLUSH_TIMEOUT_MS = 1000;

/** Starts downloading gtm.js now, if it is in use and not already requested. */
export function loadGtmNow(): void {
  if (typeof window === "undefined") return;
  window.fcLoadGtm?.();
}

/** True while GTM is configured for this page but hasn't run yet. */
export function isGtmPending(): boolean {
  if (typeof window === "undefined") return false;
  return typeof window.fcLoadGtm === "function" && !window.google_tag_manager;
}

/**
 * Resolves once Tag Manager has processed everything pushed to the dataLayer
 * so far, for the moment just before leaving the page (checkout), when an
 * unsent event would be lost. Resolves at once when GTM is already running or
 * isn't in use; otherwise injects it now and waits for a dataLayer
 * `eventCallback`, giving up after `timeoutMs`. Never rejects, never blocks
 * for longer than `timeoutMs`.
 */
export function waitForGtm({
  timeoutMs = GTM_FLUSH_TIMEOUT_MS,
}: { timeoutMs?: number } = {}): Promise<void> {
  if (!isGtmPending()) return Promise.resolve();

  return new Promise((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    const handleProcessed = () => {
      clearTimeout(timer);
      resolve();
    };

    loadGtmNow();
    window.dataLayer ??= [];
    window.dataLayer.push({
      event: GTM_FLUSH_EVENT,
      eventCallback: handleProcessed,
      eventTimeout: timeoutMs,
    });
  });
}
