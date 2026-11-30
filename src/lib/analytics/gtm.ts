/**
 * Google Tag Manager's loader, as a string for the root layout to inline
 * right after the Consent Mode default (src/lib/consent/consent.ts).
 *
 * Order is the point: the consent default must be in the dataLayer before
 * GTM's own `gtm.js` start event, so the layout renders the consent snippet
 * first and this second, both as classic inline scripts in `<head>`.
 *
 * Only rendered when NEXT_PUBLIC_GTM_ID is set, which is in Vercel's
 * Production environment only — previews and localhost never load the
 * container (tracking plan, phase 2). The container also blocks any
 * hostname other than www.formatoschile.cl (phase 5), as a second fence.
 *
 * Only the *download* of `gtm.js` is deferred: on a slow phone, GTM and the
 * Google tag (~300 KB together) otherwise compete with the content for
 * bandwidth in the first seconds. It is injected at whichever comes first:
 * after the page's `load` event plus an idle moment (2s cap), the visitor's
 * first click / keydown (not pointerdown or touchstart: those also open a
 * scroll gesture), or the first
 * `history.pushState` / `replaceState` that changes the URL (a client-side
 * navigation; Next's own replaceState to the current URL at hydration doesn't
 * count). The
 * dataLayer, its `gtm.js` start event and everything `trackEvent` pushes work
 * the same either way: GTM replays the queue, in order, when it arrives.
 * `window.fcLoadGtm()` injects it on demand (see ./gtmReady.ts).
 *
 * The start event carries `page_location` and `page_referrer` as they were on
 * landing, because GA4 reads the live URL when gtm.js runs, and that may be a
 * later page than the landing (and without its UTMs / click IDs) when the
 * visitor navigates before it arrives. The container's Google tag should send
 * those two for its first hit (docs/tracking-events.md).
 *
 * Cost: a visitor who leaves before any of those is not measured. Nothing
 * else reads GTM or GA state (campaign attributes come from the site's own
 * `fc_landing` cookie), so cart and checkout never wait on it, except the
 * bounded wait in ./gtmReady.ts.
 *
 * No `noscript` iframe: nothing on this site works without JavaScript, and
 * it would fire before consent could exist (RK, phase 3).
 */

/**
 * A GTM web container ID, e.g. GTM-WQN2XMW4. The one definition: src/env.ts
 * validates NEXT_PUBLIC_GTM_ID with it too, so the two checks cannot drift.
 */
export const GTM_ID_PATTERN = /^GTM-[A-Z0-9]+$/;

/** Longest wait for an idle moment after `load` before injecting gtm.js. */
const GTM_IDLE_TIMEOUT_MS = 2000;

/**
 * Google's standard loader, minus the `l` parameter (we use the default
 * `dataLayer`), with the script injection moved to the first of load + idle,
 * interaction or navigation.
 *
 * Returns null for anything that is not a container ID — the value is
 * interpolated into a script, and the root layout calls this on every page,
 * so a bad ID must mean "no GTM", never a 500. (Env validation normally
 * rejects it at startup; SKIP_ENV_VALIDATION turns that off.)
 */
export function buildGtmSnippet({
  containerId,
}: {
  containerId: string;
}): string | null {
  if (!GTM_ID_PATTERN.test(containerId)) {
    return null;
  }

  return [
    "(function (w, d, i) {",
    "w.dataLayer = w.dataLayer || [];",
    "w.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js', page_location: w.location.href, page_referrer: d.referrer });",
    "var isRequested = false;",
    "function load() {",
    "if (isRequested) return;",
    "isRequested = true;",
    "var f = d.getElementsByTagName('script')[0], j = d.createElement('script');",
    "j.async = true;",
    "j.src = 'https://www.googletagmanager.com/gtm.js?id=' + i;",
    "j.onerror = function () { w.fcLoadGtm = undefined; };",
    "f.parentNode.insertBefore(j, f);",
    "}",
    "w.fcLoadGtm = load;",
    "function idle() {",
    "if (w.requestIdleCallback) { w.requestIdleCallback(load, { timeout: " +
      GTM_IDLE_TIMEOUT_MS +
      " }); } else { setTimeout(load, " +
      GTM_IDLE_TIMEOUT_MS +
      "); }",
    "}",
    "if (d.readyState === 'complete') { idle(); } else { w.addEventListener('load', idle); }",
    "['click', 'keydown'].forEach(function (name) {",
    "w.addEventListener(name, load, { capture: true, once: true, passive: true });",
    "});",
    // Not undone afterwards: Next wraps these too, and restoring ours would
    // clobber its wrapper. Once requested, `load` is a no-op.
    "if (w.history) { ['pushState', 'replaceState'].forEach(function (name) {",
    "var original = w.history[name];",
    "w.history[name] = function (state, title, url) {",
    "try { if (url != null && new URL(url, w.location.href).href !== w.location.href) load(); } catch (e) {}",
    "return original.apply(this, arguments);",
    "};",
    "}); }",
    `})(window, document, '${containerId}');`,
  ].join(" ");
}
