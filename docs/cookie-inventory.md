# Cookie inventory

What www.formatoschile.cl and its Shopify checkout store in the visitor's
browser, so the cookie policy and privacy policy can be written from fact
(tracking plan, phase 3). Update this file whenever a tag, app or pixel is
added, and re-run the check below.

**Last checked: 30 November 2026**, on production, in a fresh Chromium
profile. Steps: home → catalogue → product → add to cart → "Continuar con el
pago" → checkout (form not filled) → back to the site. `CONSENT_REQUIRED` was
`false`, so the unanswered visitor counts as having granted both categories.
The GTM container then held GA4 only: no Google Ads, no Meta Pixel.

## Cookies

### Site (`www.formatoschile.cl`)

| Cookie           | Domain                 | Set by                | Purpose                                                                                                                                                          | Category    | Lifetime                                             |
| ---------------- | ---------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------- |
| `cartId`         | `www.formatoschile.cl` | Site (server)         | The visitor's Shopify cart. HTTP-only, Secure, SameSite=Lax                                                                                                      | Essential   | 30 days                                              |
| `cookie-consent` | `www.formatoschile.cl` | Site (consent dialog) | The visitor's consent choices. Written only once they answer (footer → "Configurar cookies", or the banner once it is on)                                        | Essential   | 365 days (a refusal: 30 days while the banner is on) |
| `fc_landing`     | `www.formatoschile.cl` | Site (browser)        | First landing page, referrer and campaign parameters, attached to the order as `_landing`/`_utm_*` attributes. Only with advertising consent; deleted on refusal | Advertising | 30 days                                              |
| `_ga`            | `.formatoschile.cl`    | Google Analytics 4    | Distinguishes visitors (client ID)                                                                                                                               | Analytics   | 2 years (Chrome caps it at 400 days)                 |
| `_ga_JTP6VGESGM` | `.formatoschile.cl`    | Google Analytics 4    | Current session for property G-JTP6VGESGM                                                                                                                        | Analytics   | 2 years (Chrome: 400 days)                           |
| `_fbp`           | `.formatoschile.cl`    | Meta Pixel            | Browser ID Meta uses to recognise the visitor across visits. Set by the Meta Pixel since 1 December 2026 (GTM version 4). Only with advertising consent | Advertising | 90 days                                              |
| `_fbc`           | `.formatoschile.cl`    | Meta Pixel            | Click ID from a `?fbclid=` landing (written by fbevents, or by the container's setup tag when GTM loaded after a client-side navigation). Only on arrival from a Meta ad, with advertising consent                                             | Advertising | 90 days                                              |

`_ga` and `_ga_JTP6VGESGM` are written on the parent domain, so checkout
(a subdomain) can read them. That is how the checkout pixel joins the
visitor's site session. Refusing analytics deletes both, and refusing
advertising deletes `fc_landing` (`src/lib/consent/googleCookies.ts`).

### Shopify checkout (`checkout.formatoschile.cl`)

Set by Shopify, not by our code. Names and categories are Shopify's.

| Cookie               | Domain                      | Purpose                                                                                                                       | Category    | Lifetime |
| -------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ----------- | -------- |
| `_shopify_cmp`       | `.formatoschile.cl`         | Shopify's consent record (Customer Privacy API). Its value encodes the visitor's region and the consent state Shopify applies | Essential   | 1 year   |
| `_shopify_essential` | `checkout.formatoschile.cl` | Shopify's essential checkout state. HTTP-only                                                                                 | Essential   | 1 year   |
| `_shopify_analytics` | `checkout.formatoschile.cl` | Shopify's analytics identifiers. HTTP-only                                                                                    | Analytics   | 1 year   |
| `_shopify_marketing` | `checkout.formatoschile.cl` | Shopify's marketing identifiers. HTTP-only                                                                                    | Advertising | 1 year   |

`_shopify_cmp` is on the parent domain, so the site receives it too. The site
does not read or write it. Writing it from the site was tested on 1 December
2026 and does not stick: checkout replaces a value it did not mint itself
(tracking plan, phase 3, "Customer Privacy API: what was tested").

## Browser storage (not cookies, but covered by the same rules)

| Key                                                                    | Where                    | Set by                 | Purpose                                                                                                  |
| ---------------------------------------------------------------------- | ------------------------ | ---------------------- | -------------------------------------------------------------------------------------------------------- |
| `sentryReplaySession`                                                  | Site, sessionStorage     | Sentry                 | Session replay sampling (10% of sessions, every session with an error). Cleared when the tab closes      |
| `fc_ga4_sent:<step>:<token>`                                           | Checkout, localStorage   | Our GA4 checkout pixel | Marks a checkout event as already sent, so a reload never counts it twice. Holds only the checkout token |
| `trackedSourceId`, `trackedCompleteOrderSourceId`, `__ui`, `cartToken` | Checkout, localStorage   | Shopify                | Shopify's checkout state and analytics                                                                   |
| `__quiltRouterScroll`, `_shs_state`                                    | Checkout, sessionStorage | Shopify                | Checkout page state                                                                                      |

## Not seen yet: re-check when these change

- **Google Ads** (after billing is set up): `_gcl_au`, and `_gcl_aw`/`_gcl_dc`
  after an ad click. Advertising; the site already deletes `_gcl_*` on refusal.
- **Meta Pixel** (live since 1 December 2026): `_fbp`, and `_fbc` after an ad click.
  Advertising; already deleted on refusal. Rows already listed above; remove the "not set yet" notes and re-check after publishing.
- **Thank-you page and a completed order:** not observed (no order placed in
  this check). Re-check during the next test order.
- **Payment pages** (Mercado Pago): its own cookies on its own domain, covered
  by its own policy. Not part of this inventory.
- **Shop Pay / shop.app:** only if the visitor signs in with Shop. Shopify's
  cookies, under Shopify's policy.
