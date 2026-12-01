# Tracking events

Every event the site pushes to `window.dataLayer`, its fields and what it
means. The plan behind it is `docs/plans/tracking-plan.md` (phase 2); this file
describes what the code actually does. **Change both together**: if an event is
added, renamed or changes meaning, update this file in the same commit.

Code: `src/lib/analytics/` (helper, constants, item mapper, GTM loader) and
`src/components/Analytics/` (React wrappers). Events are pushed whether or not
Tag Manager has loaded; GTM replays the queue when it does.

Tag Manager (`GTM-WQN2XMW4`) loads only where `NEXT_PUBLIC_GTM_ID` is set —
Vercel Production. Locally and on previews nothing leaves the browser. On
every page the dataLayer starts with the Consent Mode default
(`src/lib/consent/consent.ts`), then GTM's `gtm.js`, then the site's events.

### When gtm.js downloads

To keep the first seconds free for content on slow phones, the `gtm.js`
*download* waits for the first of: the page's `load` event plus an idle moment
(2s cap), the visitor's first click / keydown (not pointerdown/touchstart: they also
start a scroll), a `history.pushState` / `replaceState` to a different URL, or the cart/buy-now checkout click. The
dataLayer itself (consent default, the `gtm.js` start event, every event) is
unchanged and replayed in order. Because GA4 reads the live URL when gtm.js
runs, the start event also carries `page_location` and `page_referrer` **as at
landing** (campaign parameters included).

**Known gap (container change tried 2026-12-01, not adopted):** a visitor who
navigates client-side before gtm.js arrives has their first `page_view`
credited to the page they were on by then, without its UTMs / click IDs. The
landing `page_location` / `page_referrer` pushed with the start event are
there for a container fix, but the obvious one failed in Tag Assistant: a
dedicated initial-`page_view` tag on `gtm.js` with those two values worked,
yet the Google tag kept sending its own automatic `page_view` with
`send_page_view` set to `false` (as text, and as a boolean from a Custom
JavaScript variable, which GTM drops from the config table) — so every landing
counted twice. The draft was abandoned. Don't publish a second page_view tag
unless the automatic one is proven off in Tag Assistant first (check the
GA4-side Google tag `GTM-WS55WT3Q` settings, which may be sending it).

Cart checkout: if gtm.js hasn't run when "Pagar" is pressed, it is injected at
once and the redirect waits for `fc_checkout_click` to be processed (dataLayer
`eventCallback`), at most 1s. That flush push is the event `gtm_flush`, named
so that neither container trigger (`^fc_.*`, the ecommerce events) matches it:
otherwise it would be forwarded to GA4 as a duplicate event carrying the
previous event's labels. "Compra" (buy now) starts the download but does
not wait: the server round trip takes at least as long.

## What the site does *not* send

`begin_checkout`, `add_payment_info` and `purchase` (Meta: `InitiateCheckout`,
`AddPaymentInfo`, `Purchase`) are sent by **Shopify** from its checkout: to GA4
by our custom pixel (next section), to Meta by the Facebook & Instagram app.
The site never sends them; if it did, every checkout would count twice
(tracking plan, section 2). For the same reason, if the Google & YouTube app
is installed later (for Merchant Center / Google Shopping), its GA4
measurement must stay **off**: only the pixel sends checkout events to GA4.

## Checkout events (Shopify custom pixel)

Sent from Shopify's checkout by `shopify/pixels/ga4-checkout.js`, pasted into
Shopify admin → Settings → Customer events ("GA4 checkout"; permission:
Analytics; not data sale). Not through Tag Manager — they go straight to
`G-JTP6VGESGM` with gtag.

| GA4 event | Shopify event | Sent | Extra fields |
| --- | --- | --- | --- |
| `begin_checkout` | `checkout_started` | Once per checkout (Shopify fires it on every entry; deduplicated by checkout token) | `checkout_wait_ms`, `route` (when the site's button sent the shopper; see below) |
| `add_payment_info` | `payment_info_submitted` | Once per checkout | — |
| `purchase` | `checkout_completed` | Once per order (deduplicated by checkout token, stable across thank-you page loads) | `transaction_id` (numeric order ID), `tax`, `coupon` |

**Tap-to-checkout wait.** "Compra" and the cart's checkout button add
`fc_tap` (tap time, epoch ms) and `fc_route` (`buy_now` / `cart`) to the
checkout URL (`src/lib/analytics/checkoutTiming.ts`). The pixel turns them
into `checkout_wait_ms` (checkout start minus tap, both on the shopper's
device) and `route` (same parameter as `fc_checkout_click`) on
`begin_checkout`. Missing when the checkout
was reached another way (e.g. the server-action fallback in the cart), or
the wait is outside 0–2 minutes. Reported in
[`ga4-reports.md`](./ga4-reports.md#checkout-wait--how-long-does-compra-take).

All three carry `currency`, `value` (total paid, IVA included), `items` in the
same format as the site's events, the real `page_location` / `page_referrer`
(the sandbox would report its own URL), and the `client_id` and
`session_id` from the site's `_ga` and `_ga_JTP6VGESGM` cookies, so checkout
stays in the visitor's journey. Both IDs are set on gtag's `config` and go out
as `cid` / `sid` (verified live, 27 November 2026). Without those cookies, or if they cannot be read, the
events still go out, as a new user.

URLs are sent without query string or hash, and with the checkout or order ID
in the path replaced by `(token)`: checkout URLs carry session tokens, and
this way every checkout reports as one page
(`/checkouts/cn/(token)/es-cl`) and every thank-you page as another.

## Campaign attributes on orders

Not a dataLayer event: the campaign that brought the visitor travels to the
Shopify order as **cart attributes**, so every order names its source in
Shopify admin (order page → *Additional details*) and in the Admin API,
whatever GA4 sees. Code: `src/lib/attribution/` and `src/components/cart/actions.ts`.

| Attribute | Value |
| --- | --- |
| `_landing` | Path of the landing page (no query string) |
| `_referrer` | External referrer, origin + path only; absent for direct and same-site |
| `_landed_at` | ISO timestamp of that landing |
| `_utm_source`, `_utm_medium`, `_utm_campaign`, `_utm_term`, `_utm_content` | From the landing URL |
| `_gclid`, `_gbraid`, `_wbraid`, `_fbclid` | Ad click IDs from the landing URL |

Only attributes with a value are sent. The underscore hides them from the
buyer at checkout.

- **Captured** in the browser on every full page load into the `fc_landing`
  cookie (30 days, first-party, `SameSite=Lax`). Rule — *last campaign touch*:
  a landing with any `utm_*` or click ID replaces what is stored; a bare
  landing is stored only when nothing is, so an organic first visit is
  recorded but never overwrites an earlier campaign. A **reload or
  back/forward** visit is not a landing (it would let an old campaign URL
  overwrite a newer one).
- **Size-safe**: values are capped at 255 code points (an emoji is never
  split), and the cookie is shrunk to fit ~3.8 KB encoded, so a long URL can
  never make the browser silently drop the write.
- **Referrer**: the current host, `*.formatoschile.cl` (site and checkout),
  `shop.app` and `*.myshopify.com` are never a source — a visitor coming back
  from checkout is not credited to checkout.
- **Attached** server-side when the cart is created (`cartCreate`): the first
  add to cart and every "Comprar ahora" (its own cart). Keys are fixed, values
  cleaned and capped again; the cookie is client-written and treated as
  untrusted. If Shopify rejects the attributes, the cart is created again
  without them — tracking never blocks a purchase. A cart that already
  existed before a new campaign landing keeps the attributes it was created
  with.
- **Advertising consent only**:
  - nothing is captured without it; a visitor who lands before answering the
    banner is captured **when they accept**, from the URL they arrived with;
  - the server re-checks the `cookie-consent` cookie before attaching anything;
  - a **refusal** deletes `fc_landing` with the other advertising cookies *and*
    blanks the attributes already on the cart (`forgetCampaign` →
    `cartAttributesUpdate` with every key set to an empty value — Shopify does
    not document whether that mutation replaces or merges, and empty values
    remove the data either way). `redirectToCheckout` repeats the blanking for
    refusers, in case that call never landed;
  - while the banner is off (`CONSENT_REQUIRED = false`) the default is granted.
- **To verify on the first real order after deploy**: the attributes appear
  under *Additional details*; and once, that a refusal before checkout leaves
  them empty.

## Fields on every push

| Field | Values | Notes |
| --- | --- | --- |
| `event` | see below | Constants in `ANALYTICS_EVENTS` |
| `page_type` | `home`, `catalog`, `category`, `product`, `faq`, `contact`, `legal`, `other` | From the URL path, `getPageType` |
| `page_location` | Full URL at the moment of the push | Sent by both GA4 event tags as `page_location`. Needed because on a client-side navigation GA4 learns of the new page only from its history-change `page_view`, which arrives *after* the new page's first events — without it, `view_item` etc. would be credited to the previous page. The order (events before that `page_view`) is expected and harmless |
| `location` | `card`, `featured_card`, `template_card`, `related_card`, `product_page`, `cart`, `contact_page` | Where the interaction happened |
| `route` | `cart`, `buy_now` | Checkout events only |
| `preview_page` | 2, 3, … | `fc_preview_page` only |
| `error_reason` | the error shown to the visitor | `fc_checkout_error` only |
| `search_term` | the trimmed search text | `fc_search` only |
| `search_results` | number, first page only (≤ page size) | `fc_search` only |

Every push sets **all** label fields, `undefined` where the event does not use
them, and non-ecommerce pushes set `ecommerce: null`, so nothing can leak from
one event into the next in GTM's data model.

## Ecommerce events (GA4; Meta where noted)

Each is preceded by a `{ ecommerce: null }` push. The `ecommerce` object is
`{ currency, value, items, item_list_name? }`, with `value` = Σ price × quantity.

Each item, built only by `toAnalyticsItem` / `cartItemToAnalyticsItem`:

| Field | From |
| --- | --- |
| `item_id` | Numeric Shopify **variant** ID (`gid://shopify/ProductVariant/123` → `123`). The checkout pixel sends the same ID — confirmed on the test order, 27 November 2026 |
| `item_name` | Product title |
| `item_category` | `productType` (`laboral`, `civil`, `societario`), `General` if empty |
| `price` | Variant list price, number, CLP, as Shopify returns it, IVA included (prices include IVA, settled 27 November 2026). Cart lines use the same variant price, not the line cost after discounts |
| `quantity` | 1, or the cart line's quantity |
| `item_list_name` | `catalog`, `category`, `featured_home`, `related` — list events only |
| `index` | Position in that list, from 0 |

| Event | Meta | Fires when | Where |
| --- | --- | --- | --- |
| `view_item_list` | — | A product list renders. Once per item: "load more" reports only the new items; a new search or filter reports the new list | `DocumentsCatalog`, `CategoryCatalog`, `FeaturedTemplates`, `RelatedProducts` |
| `select_item` | — | A product card's link is clicked, with `location` = the card kind | `ProductLink` in `DocumentCard`, `FeaturedCard`, `TemplateCard`, `RelatedProductCard` |
| `view_item` | `ViewContent` | Product page shown, with the first variant | `TrackViewItem` in `product/[handle]/page.tsx` |
| `add_to_cart` | `AddToCart` | Shopify **confirmed** the add (a failed add is not counted). Also the cart's "+" button, quantity 1, `location: cart` | `AddToCart`, `EditItemQuantityButton` |
| `remove_from_cart` | — | Shopify confirmed the removal: the cart's ✕ (whole line) or "−" (quantity 1) | `DeleteItemButton`, `EditItemQuantityButton` |
| `view_cart` | — | The cart panel opens with items in it. Once per opening; adding to cart opens it, so an add is usually followed by a `view_cart` | `useTrackViewCart` in `CartModal` |

## Formatos events (GA4 only, `fc_` prefix)

| Event | Fires when | Labels | Where |
| --- | --- | --- | --- |
| `fc_preview_open` | The preview PDF has loaded on a product page | — | `useTrackPreview` in `PdfViewer` |
| `fc_preview_page` | Page N (N ≥ 2) of the preview is shown for the first time on that page view | `preview_page` | same |
| `fc_checkout_click` | "Continuar con el pago" in the cart, or a "Compra" button | `route`, `location` | `CheckoutForm`, `BuyButton` |
| `fc_checkout_error` | "Compra" could not create the checkout and the error toast showed | `route: buy_now`, `location`, `error_reason` | `BuyButton` |
| `fc_search` | Results for a new search term rendered (catalog or category). Not repeated for the same term | `search_term`, `search_results` | `useTrackSearch` |
| `fc_contact_click` | The `mailto:` link on `/contacto` | `location: contact_page` | `ContactEmailLink` |

Meta tags in the container (`docs/gtm/container-v4.json`; v3 published 1 December 2026 as GTM version 4, v4 adds `fbq.allowDuplicatePageViews`): `PageView` on every page and every client-side change of **pathname** (not pushed by the site: the tag fires on All Pages and History change and drops the call when the pathname is the one already counted, so catalogue search, filters, the `?Opcion=` variant selector and `#` anchors never add PageViews; a Meta PageView is a new pathname), `ViewContent` on `view_item`, `AddToCart` on `add_to_cart`. Parameters, read from the same `ecommerce` object: `content_ids` (`items[].item_id` as strings, numeric variant IDs), `content_type: product`, `contents [{id, quantity}]`, `value`, `currency` (CLP), plus `content_name` (`item_name`) on `ViewContent`. No `eventID`: there is no server-side Conversions API from the site, so there is nothing to deduplicate against. All gated on `ad_storage`, `ad_user_data` and `ad_personalization`. The setup tag also sets `fbq.disablePushState` and `autoConfig` off, so the Pixel does no navigation or button tracking of its own (it would bypass the container's consent gate) — except one PageView of its own when the browser restores a page from the back/forward cache, which the container cannot see and consent revoke still stops. It also sets `fbq.allowDuplicatePageViews = true`: without it fbevents sends only the first PageView of a page load and silently drops the ones the tag sends on client-side navigations. And `updateConsent` calls `fbq('consent', 'grant' | 'revoke')` on every choice. Before `init`, the setup tag writes `_fbc` from the landing's `fbclid` (the `gtm.js` event's `page_location`, else the `fc_landing` cookie) unless `_fbc` already holds that same click, with the click's own time (`gtm.start`, or `landedAt` from `fc_landing`). This matters when GTM loaded late (the visitor navigated first, see "When gtm.js downloads"): fbevents then never sees the `fbclid` in the URL. Only well-formed IDs are written (`[A-Za-z0-9_-]`, 20–255 characters); `fc_landing` never shortens click IDs, so the fallback is never a cut one. **Known, accepted gap:** in that case the landing PageView itself is reported with the URL current when the tag ran, not the landing URL.

`fc_checkout_click` is **never** forwarded to Meta: Shopify sends the real
`InitiateCheckout` when checkout loads.

## Known gaps

- A failure of the cart's own checkout redirect (`redirectToCheckout` throwing) is not reported as `fc_checkout_error`; it goes to Sentry and the error page.
- `view_item_list` for the home rail and related products fires when they render, not when scrolled into view.
- Coming back to a page (Back button, or a link to a page visited moments ago) counts as a new view: `view_item`, `view_item_list` and the preview events fire again, as GA4's `page_view` does. In development, React Strict Mode makes these fire twice on first load; production builds do not.
- Page views are not pushed by the site: GA4's enhanced measurement records them on history changes (tracking plan, phase 1), and the Meta PageView tag fires on a History change trigger, deduplicated by pathname.

## Checking it

In the browser console on any page, `window.dataLayer` lists every push in
order. Unit tests: `bun run test`.

End to end: `bun run test:tracking` (`scripts/tracking-smoke.ts`) walks the
funnel in a real browser and checks every event in this file except
`fc_checkout_error`, plus the rules under "Fields on every push". Run it
against a production build (`bun run build && bun run start`, or a preview
URL as argument): in `next dev` Strict Mode duplicates pushes and it fails
on duplicates. It creates real (abandoned) Shopify carts but never reaches
checkout. Its label list mirrors `LABEL_KEYS` in `trackEvent.ts`; change
both together.
