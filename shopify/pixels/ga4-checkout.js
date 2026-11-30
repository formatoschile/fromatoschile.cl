/*
 * Formatos Chile — GA4 checkout events (Shopify custom pixel)
 *
 * Pasted into Shopify admin → Settings → Customer events → "GA4 checkout".
 * This file is the source of truth: change it here, review, then paste.
 * Plan: docs/plans/tracking-plan.md, phase 4. Events: docs/tracking-events.md.
 *
 * Why a pixel: none of the site's code runs on checkout.formatoschile.cl, so
 * begin_checkout, add_payment_info and purchase must be sent from Shopify.
 * The site never sends them (tracking plan, section 2).
 *
 * Admin settings for this pixel:
 *   Permission: Required → Analytics only.
 *   Data sale: "Data collected does not qualify as data sale".
 *
 * How it stays one journey with the site:
 *   - client_id comes from the `_ga` cookie, which the site's GA4 tag wrote on
 *     .formatoschile.cl and checkout (a subdomain) can read;
 *   - session_id comes from the `_ga_<stream>` cookie, so checkout lands in the
 *     visitor's current session, not a new one. Both IDs are set on the
 *     `config` call, where gtag treats them as fields (`cid`, `sid`), not as
 *     event parameters (`ep.session_id`) — verified live in the collect
 *     request, 27 November 2026;
 *   - a cookie that cannot be read counts as missing: events still go out;
 *   - gtag here stores nothing (client_storage: none) — the sandbox is another
 *     origin and would otherwise mint its own, different client ID.
 *
 * The sandbox reports its own URL to gtag, so every event carries the real
 * top-frame page_location from the event context, cleaned: no query string
 * or hash (session tokens `_r`, `_s`, `_y`), and the checkout / order ID in
 * the path replaced by `(token)`. So no identifier reaches GA4, and every
 * checkout reports as one page, every thank-you page as another.
 *
 * The page at load, cleaned the same way, also goes on the `config` call:
 * gtag uses it for hits that set no page_location of their own — notably
 * the page_view GA4's enhanced measurement sends when the sandbox mirrors
 * the checkout URL — instead of the sandbox's own address. It stays the
 * page at load; our three events always set their own.
 *
 * Items use the same fields as the site (src/lib/analytics/items.ts):
 * item_id = numeric variant ID, item_name, item_category = product type,
 * price = variant price (IVA included), quantity.
 *
 * value = total paid, IVA included (prices include IVA since 27 Nov 2026).
 *
 * Each event is sent once per checkout token (purchase falls back to the
 * order ID if there is no token). The key is claimed in memory before any
 * await, so two copies arriving together cannot both go out, and stored only
 * after gtag has the event, so an interrupted send is retried on next load.
 *
 * Tap-to-checkout wait: the site's checkout buttons add `fc_tap` (tap time,
 * epoch ms, device clock) and `fc_route` (buy_now | cart) to the checkout
 * URL (src/lib/analytics/checkoutTiming.ts). On checkout_started the pixel
 * sends `checkout_wait_ms` = now − fc_tap, measured on the same device, and
 * `route` (the same parameter as the site's fc_checkout_click) with
 * begin_checkout. Only on the first entry (the event is
 * sent once per checkout), and only when the wait is plausible (0–2 min): a
 * reopened old link or a changed device clock would otherwise skew it.
 * GA4: custom metric "Checkout wait" (`checkout_wait_ms`, milliseconds);
 * `route` is already the "Checkout route" dimension (docs/ga4-reports.md).
 *
 * The Google & YouTube app, if installed later for Merchant Center, must
 * have its GA4 measurement off, or every purchase counts twice.
 */

const MEASUREMENT_ID = "G-JTP6VGESGM";
const DEFAULT_CATEGORY = "General";
// GA4's stream cookie is `_ga_` + the measurement ID without the `G-`.
const SESSION_COOKIE = "_ga_" + MEASUREMENT_ID.replace(/^G-/, "");
const SENT_KEY_PREFIX = "fc_ga4_sent:";
const claimedKeys = new Set();
// Keep in sync with src/lib/analytics/checkoutTiming.ts.
const TAP_PARAM = "fc_tap";
const ROUTE_PARAM = "fc_route";
const ROUTES = ["buy_now", "cart"];
const MAX_PLAUSIBLE_WAIT_MS = 2 * 60 * 1000;

const script = document.createElement("script");
script.setAttribute(
  "src",
  "https://www.googletagmanager.com/gtag/js?id=" + MEASUREMENT_ID
);
script.setAttribute("async", "");
document.head.appendChild(script);

window.dataLayer = window.dataLayer || [];
function gtag() {
  window.dataLayer.push(arguments);
}

gtag("consent", "default", consentStateFrom({ privacy: init.customerPrivacy }));
subscribeToConsentChanges();

const ready = configure();

analytics.subscribe("checkout_started", function (event) {
  // Read the clock now, before any await, so the wait ends at checkout start.
  const timing = checkoutTiming({ event, now: Date.now() });
  send({
    event,
    name: "begin_checkout",
    onceKey: checkoutKey({ event, step: "begin" }),
    extra: timing,
  });
});

analytics.subscribe("payment_info_submitted", function (event) {
  send({
    event,
    name: "add_payment_info",
    onceKey: checkoutKey({ event, step: "payment" }),
  });
});

analytics.subscribe("checkout_completed", function (event) {
  const checkout = event.data.checkout;
  const order = checkout.order;
  const orderId = order && order.id ? numericId(order.id) : null;
  // Dedupe on the checkout token: it is the same on every load of the
  // thank-you page, whether or not that load carries the order ID.
  const dedupeId = checkout.token || orderId;
  send({
    event,
    name: "purchase",
    onceKey: dedupeId ? "purchase:" + dedupeId : null,
    // Shopify documents an order ID on checkout_completed; if it is ever
    // missing, the token still gives GA4 something to dedupe on.
    extra: purchaseParams({
      checkout,
      transactionId: orderId || checkout.token || null,
    }),
  });
});

/**
 * Consent changes made on Shopify's pages (its banner, when enabled). The
 * custom-pixel docs show both `api.customerPrivacy` and a bare
 * `customerPrivacy`; use whichever exists, and never crash on load over it.
 */
function subscribeToConsentChanges() {
  const privacyApi =
    typeof api !== "undefined" && api && api.customerPrivacy
      ? api.customerPrivacy
      : typeof customerPrivacy !== "undefined"
        ? customerPrivacy
        : null;
  if (!privacyApi || typeof privacyApi.subscribe !== "function") return;

  privacyApi.subscribe("visitorConsentCollected", function (event) {
    // No state in the event: leave consent as it is, never deny by accident.
    if (!event || !event.customerPrivacy) return;
    gtag(
      "consent",
      "update",
      consentStateFrom({ privacy: event.customerPrivacy })
    );
  });
}

/** Reads the site's GA cookies, then configures gtag with them. */
async function configure() {
  const ga = await readCookie({ name: "_ga" });
  const gaSession = await readCookie({ name: SESSION_COOKIE });
  const config = {
    send_page_view: false,
    client_storage: "none",
  };
  const page = initialPage();
  if (page.location) config.page_location = page.location;
  if (page.referrer) config.page_referrer = page.referrer;
  const clientId = clientIdFrom({ cookie: ga });
  if (clientId) config.client_id = clientId;
  const sessionId = sessionIdFrom({ cookie: gaSession });
  if (sessionId) config.session_id = sessionId;

  gtag("js", new Date());
  gtag("config", MEASUREMENT_ID, config);
}

async function send({ event, name, onceKey, extra }) {
  if (onceKey) {
    // Claim synchronously, before any await, so a second copy of the same
    // event arriving meanwhile is dropped.
    if (claimedKeys.has(onceKey)) return;
    claimedKeys.add(onceKey);
    if (await wasSent({ key: onceKey })) return;
  }

  await ready;
  const checkout = event.data.checkout;
  const params = Object.assign(
    {
      send_to: MEASUREMENT_ID,
      currency: checkout.currencyCode || "CLP",
      value: amount({ money: checkout.totalPrice }),
      items: (checkout.lineItems || []).map(function (line) {
        return toItem({ line });
      }),
      page_location: cleanUrl({ url: event.context.document.location.href }),
      page_referrer: cleanUrl({ url: event.context.document.referrer }),
    },
    extra || {}
  );

  gtag("event", name, params);
  // Recorded only once handed to gtag: leaving before this point loses
  // nothing, and the next load retries.
  if (onceKey) await markSent({ key: onceKey });
}

function purchaseParams({ checkout, transactionId }) {
  return {
    transaction_id: transactionId || undefined,
    tax: amount({ money: checkout.totalTax }),
    coupon: discountCodes({ checkout }),
  };
}

function toItem({ line }) {
  const variant = line.variant || {};
  const product = variant.product || {};
  return {
    item_id: variant.id ? numericId(variant.id) : "",
    item_name: product.title || line.title || "",
    item_category: product.type || DEFAULT_CATEGORY,
    price: variant.price ? Number(variant.price.amount) : 0,
    quantity: line.quantity || 1,
  };
}

function discountCodes({ checkout }) {
  const codes = (checkout.discountApplications || [])
    .filter(function (d) {
      return d.type === "DISCOUNT_CODE" && d.title;
    })
    .map(function (d) {
      return d.title;
    });
  return codes.length ? codes.join(",") : undefined;
}

/**
 * `checkout_wait_ms` and `route` from the URL the site sent the
 * shopper to, or nothing when the URL has no plausible tap time (a checkout
 * reached another way, an old link reopened, a clock change).
 */
function checkoutTiming({ event, now }) {
  const doc = event.context && event.context.document;
  let params;
  try {
    params = new URL(doc && doc.location && doc.location.href).searchParams;
  } catch {
    return undefined;
  }

  const tappedAt = Number(params.get(TAP_PARAM));
  const wait = now - tappedAt;
  if (!tappedAt || !(wait >= 0 && wait <= MAX_PLAUSIBLE_WAIT_MS)) {
    return undefined;
  }

  const route = params.get(ROUTE_PARAM);
  return {
    checkout_wait_ms: Math.round(wait),
    route: ROUTES.indexOf(route) >= 0 ? route : "unknown",
  };
}

/** checkout_started fires on every entry to checkout: once per checkout. */
function checkoutKey({ event, step }) {
  const token = event.data.checkout.token;
  return token ? step + ":" + token : null;
}

/** A cookie that cannot be read is treated as missing. */
async function readCookie({ name }) {
  try {
    return (await browser.cookie.get(name)) || "";
  } catch {
    return "";
  }
}

async function wasSent({ key }) {
  try {
    return (await browser.localStorage.getItem(SENT_KEY_PREFIX + key)) === "1";
  } catch {
    return false;
  }
}

async function markSent({ key }) {
  try {
    await browser.localStorage.setItem(SENT_KEY_PREFIX + key, "1");
  } catch {
    // Best effort: a failed mark risks one duplicate on a later load.
  }
}

/** The top-frame page at load, from Shopify's `init` context, cleaned. */
function initialPage() {
  const doc = init && init.context && init.context.document;
  if (!doc) return {};
  return {
    location: cleanUrl({ url: doc.location && doc.location.href }),
    referrer: cleanUrl({ url: doc.referrer }),
  };
}

/**
 * Origin and path only — no query string or hash — with checkout and order
 * IDs in the path masked:
 * `/checkouts/cn/hWNJ…/thank-you?_r=…` → `/checkouts/cn/(token)/thank-you`.
 */
function cleanUrl({ url }) {
  if (!url) return undefined;
  let base;
  try {
    const parsed = new URL(url);
    base = parsed.origin + parsed.pathname;
  } catch {
    base = String(url).split(/[?#]/)[0];
  }
  return base
    .replace(/\/checkouts\/([a-z]{1,2}\/)?[^/]+/, "/checkouts/$1(token)")
    .replace(/\/orders\/[^/]+/, "/orders/(token)");
}

/** `gid://shopify/ProductVariant/123` → "123"; "123" stays "123". */
function numericId(id) {
  return String(id).split("/").pop();
}

function amount({ money }) {
  return money && money.amount != null ? Number(money.amount) : 0;
}

/** `GA1.1.123456789.1700000000` → "123456789.1700000000". */
function clientIdFrom({ cookie }) {
  const match = /^GA\d\.\d\.(\d+\.\d+)$/.exec(cookie || "");
  return match ? match[1] : null;
}

/**
 * The current session ID from the stream cookie, in either format:
 * `GS1.1.1700000000.3.1...` (older) or `GS2.1.s1700000000$o3$g1...` (newer).
 */
function sessionIdFrom({ cookie }) {
  if (!cookie) return null;
  const v2 = /^GS2\.\d\.s(\d+)/.exec(cookie);
  if (v2) return v2[1];
  const v1 = /^GS1\.\d\.(\d+)/.exec(cookie);
  return v1 ? v1[1] : null;
}

function consentStateFrom({ privacy }) {
  const p = privacy || {};
  const analytics = p.analyticsProcessingAllowed ? "granted" : "denied";
  const marketing = p.marketingAllowed ? "granted" : "denied";
  return {
    analytics_storage: analytics,
    ad_storage: marketing,
    ad_user_data: marketing,
    ad_personalization: marketing,
  };
}
