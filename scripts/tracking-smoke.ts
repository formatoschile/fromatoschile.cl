/**
 * Walks the shop funnel in a real browser and asserts that the site's
 * tracking events are pushed: catalogue → search → product → preview → add
 * to cart → cart → checkout click (both routes) → contact.
 *
 * This exists because tracking breaks without anyone noticing. Nothing looks
 * different when an event stops being pushed, no unit test fails, and the
 * first sign is a funnel that has been empty for weeks. A refactor that moves
 * a handler or drops a prop is exactly the kind of change that does it.
 *
 * Reads window.dataLayer rather than the UI or the network: the dataLayer is
 * the contract between the site and Tag Manager (docs/tracking-events.md), so
 * it is what this checks. Ported from RK's `scripts/tracking-smoke.ts`.
 *
 *   bun run build && bun run start      # in another terminal
 *   bun run test:tracking               # http://localhost:3000
 *   bun run test:tracking <base-url>    # a Vercel preview, for example
 *
 * Run it against a **production build**: in `next dev`, React Strict Mode
 * pushes some events twice, and this fails on duplicates by design.
 *
 * What it touches outside the browser:
 * - Shopify: adding to cart and "Comprar ahora" create real carts (each
 *   with this run's campaign attributes). An abandoned cart is not a
 *   checkout or an order, so nothing shows up in Shopify's reports.
 * - Shopify checkout: never reached. Requests to the checkout host are
 *   aborted, so the checkout pixel never runs and GA4 gets no
 *   begin_checkout.
 * - GA4: nothing locally or on a preview, where NEXT_PUBLIC_GTM_ID is unset
 *   and GTM never loads. On production every event would reach GA4 as a
 *   real visit, so production URLs are refused unless you pass
 *   --allow-production.
 */

import {
  ANALYTICS_EVENTS,
  CHECKOUT_ROUTES,
  ITEM_LISTS,
  LOCATIONS,
} from "../src/lib/analytics/events";
import { LANDING_COOKIE_NAME } from "../src/lib/attribution/landing";
import { CONSENT_REQUIRED } from "../src/lib/consent/consent";

const args = process.argv.slice(2);
const IS_PRODUCTION_ALLOWED = args.includes("--allow-production");
const BASE_URL = (
  args.find((arg) => !arg.startsWith("--")) ?? "http://localhost:3000"
).replace(/\/$/, "");
const SESSION = "fc-tracking-smoke";
const CAMPAIGN = "tracking-smoke";

/** Hosts a checkout redirect can land on; aborted so checkout never loads. */
const CHECKOUT_HOSTS = [
  "https://checkout.formatoschile.cl/**",
  "https://*.myshopify.com/**",
  "https://shop.app/**",
];

/** Kept in sync with LABEL_KEYS in src/lib/analytics/trackEvent.ts. */
const LABEL_KEYS = [
  "location",
  "route",
  "preview_page",
  "error_reason",
  "search_term",
  "search_results",
] as const;

type LabelKey = (typeof LABEL_KEYS)[number];

/** Which labels each event may set; every other label must be undefined. */
const ALLOWED_LABELS: Record<string, readonly LabelKey[]> = {
  [ANALYTICS_EVENTS.viewItemList]: [],
  [ANALYTICS_EVENTS.selectItem]: ["location"],
  [ANALYTICS_EVENTS.viewItem]: [],
  [ANALYTICS_EVENTS.addToCart]: ["location"],
  [ANALYTICS_EVENTS.removeFromCart]: ["location"],
  [ANALYTICS_EVENTS.viewCart]: ["location"],
  [ANALYTICS_EVENTS.previewOpen]: [],
  [ANALYTICS_EVENTS.previewPage]: ["preview_page"],
  [ANALYTICS_EVENTS.checkoutClick]: ["route", "location"],
  [ANALYTICS_EVENTS.checkoutError]: ["route", "location", "error_reason"],
  [ANALYTICS_EVENTS.search]: ["search_term", "search_results"],
  [ANALYTICS_EVENTS.contactClick]: ["location"],
};

const ECOMMERCE_EVENTS = new Set<string>([
  ANALYTICS_EVENTS.viewItemList,
  ANALYTICS_EVENTS.selectItem,
  ANALYTICS_EVENTS.viewItem,
  ANALYTICS_EVENTS.addToCart,
  ANALYTICS_EVENTS.removeFromCart,
  ANALYTICS_EVENTS.viewCart,
]);

interface AnalyticsItemPush {
  item_id: string;
  item_name: string;
  item_category: string;
  price: number;
  quantity: number;
  item_list_name?: string;
  index?: number;
}

interface TrackedEvent {
  event: string;
  page_type?: string;
  page_location?: string;
  location?: string;
  route?: string;
  preview_page?: number;
  error_reason?: string;
  search_term?: string;
  search_results?: number;
  ecommerce?: {
    currency: string;
    value: number;
    items: AnalyticsItemPush[];
    item_list_name?: string;
  } | null;
  /** Added by readEvents: label keys the push did not set at all. */
  missingKeys: string[];
  /** Added by readEvents: the push before it was `{ ecommerce: null }`. */
  isClearedBefore: boolean;
}

const failures: string[] = [];

/** How many site events were in the dataLayer at the last read. */
let cursor = 0;

await main();

async function main(): Promise<void> {
  if (isProductionUrl(BASE_URL) && !IS_PRODUCTION_ALLOWED) {
    console.error(
      `${BASE_URL} is production: every event would reach GA4 as a real ` +
        "visit. Run it against a local production build or a preview, or " +
        "pass --allow-production if that is really what you want."
    );
    process.exit(2);
  }

  console.log(`Tracking smoke test against ${BASE_URL}\n`);

  // Start as a visitor who has never been here: no consent answer, no cart,
  // no stored campaign. The session reuses a browser profile, so without
  // this a second run would inherit the first one's cart and cookies.
  await agentBrowser(["open", BASE_URL]);
  await agentBrowser(["cookies", "clear"]);
  await evaluate(
    `(() => { try { localStorage.clear(); sessionStorage.clear(); } catch (e) {} return JSON.stringify("ok"); })()`
  );
  for (const host of CHECKOUT_HOSTS) {
    await agentBrowser(["network", "route", host, "--abort"]);
  }

  try {
    await walkCatalog();
    const product = await walkProduct();
    await walkCart({ productItem: product?.item });
    await walkBuyNow({ productPath: product?.path });
    await walkContact();
  } finally {
    await agentBrowser(["close"]).catch(() => undefined);
  }

  console.log("");

  if (failures.length > 0) {
    console.error(`${failures.length} tracking check(s) failed:`);
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exit(1);
  }

  console.log("All tracking events pushed as expected.");
}

/** Landing from a campaign, consent, the product list and a search. */
async function walkCatalog(): Promise<void> {
  await openPage(
    `/todos-los-documentos?utm_source=smoke&utm_medium=test&utm_campaign=${CAMPAIGN}`
  );

  // GTM replays the dataLayer in order and treats a consent type it has not
  // been told about as granted, so the default must come first — before any
  // event on the page. It is inlined in the root layout for that reason.
  console.log("Consent Mode default:");
  await expectConsentDefaultFirst();

  console.log(
    CONSENT_REQUIRED ? "\nAccepting cookies:" : "\nConsent, no banner:"
  );
  await reachGrantedState();

  console.log("\nCatalogue from a campaign link:");
  const landing = await readNewEvents();
  const list = expectEvent({
    events: landing,
    event: ANALYTICS_EVENTS.viewItemList,
    matches: { page_type: "catalog" },
  });
  if (list) {
    expectItems({ pushed: list, listName: ITEM_LISTS.catalog });
  }

  const storedCampaign = await evaluate<string>(
    `(() => JSON.stringify(decodeURIComponent((document.cookie.match(/(?:^|; )${LANDING_COOKIE_NAME}=([^;]*)/) || [])[1] || "")))()`
  );
  check({
    isOk: storedCampaign.includes(CAMPAIGN),
    pass: `${LANDING_COOKIE_NAME} cookie holds utm_campaign=${CAMPAIGN}`,
    fail: `${LANDING_COOKIE_NAME} cookie missing the campaign (got ${JSON.stringify(storedCampaign)})`,
  });

  // Search for a word from the first card's title, so it has results
  // whatever the catalogue holds that day.
  const term = await evaluate<string>(
    `(() => {
       const title = document.querySelector('main a[href^="/product/"]:not([aria-label]) h3')?.textContent || "";
       const word = title.split(/\\s+/).find(w => w.length >= 5) || title.trim();
       return JSON.stringify(word.replace(/[^\\p{L}\\p{N}]/gu, ""));
     })()`
  );
  await agentBrowser(["fill", 'input[aria-label="Buscar documentos"]', term]);
  await agentBrowser(["wait", "2000"]);

  console.log(`\nSearching for "${term}":`);
  const search = expectEvent({
    events: await readNewEvents(),
    event: ANALYTICS_EVENTS.search,
    matches: { search_term: term, page_type: "catalog" },
  });
  check({
    isOk: (search?.search_results ?? 0) > 0,
    pass: `search_results = ${search?.search_results}`,
    fail: `search_results was ${search?.search_results}, expected > 0`,
  });
}

/**
 * From a catalogue card to the product page, its preview and the add to
 * cart. Returns the viewed item, so later steps can check the same variant
 * ID travels through the cart, and the page's path to come back to.
 */
async function walkProduct(): Promise<
  { item: AnalyticsItemPush; path: string } | undefined
> {
  // A plain document card (the featured card's link carries an aria-label).
  // A real click through the browser, so the Link's handler and the
  // client-side navigation both run as they do for a visitor.
  await agentBrowser(["click", 'main a[href^="/product/"]:not([aria-label])']);
  await agentBrowser(["wait", 'button[aria-label="Agregar al carrito"]']);
  await agentBrowser(["wait", "2000"]);

  console.log("\nClicking a catalogue card, then the product page:");
  const arrival = await readNewEvents();
  const select = expectEvent({
    events: arrival,
    event: ANALYTICS_EVENTS.selectItem,
    matches: { location: LOCATIONS.card, page_type: "catalog" },
  });
  const view = expectEvent({
    events: arrival,
    event: ANALYTICS_EVENTS.viewItem,
    matches: { page_type: "product" },
  });
  if (select) expectItems({ pushed: select, listName: ITEM_LISTS.catalog });
  if (view) expectItems({ pushed: view });

  const selected = select?.ecommerce?.items[0];
  const viewed = view?.ecommerce?.items[0];
  check({
    isOk: Boolean(selected && viewed && selected.item_id === viewed.item_id),
    pass: `select_item and view_item name the same variant (${viewed?.item_id})`,
    fail: `select_item ${selected?.item_id} ≠ view_item ${viewed?.item_id}`,
  });
  check({
    isOk: Boolean(view?.page_location?.includes("/product/")),
    pass: "view_item carries the product URL as page_location",
    fail: `view_item page_location was ${view?.page_location}`,
  });
  // The preview loads a PDF; it may have reported already or need a moment.
  if (
    !arrival.some((pushed) => pushed.event === ANALYTICS_EVENTS.previewOpen)
  ) {
    await agentBrowser(["wait", "4000"]);
    arrival.push(...(await readNewEvents()));
  }
  expectEvent({
    events: arrival,
    event: ANALYTICS_EVENTS.previewOpen,
    matches: { page_type: "product" },
  });

  await agentBrowser(["click", 'button[aria-label="Página siguiente"]']);
  await agentBrowser(["wait", "1500"]);

  console.log("\nTurning to page 2 of the preview:");
  expectEvent({
    events: await readNewEvents(),
    event: ANALYTICS_EVENTS.previewPage,
    matches: { preview_page: 2 },
  });

  await agentBrowser(["click", 'button[aria-label="Agregar al carrito"]']);
  await agentBrowser(["wait", "4000"]);

  // Counted only once Shopify confirms the add; opening the cart follows.
  console.log("\nAdding to cart:");
  const added = await readNewEvents();
  const addToCart = expectEvent({
    events: added,
    event: ANALYTICS_EVENTS.addToCart,
    matches: { location: LOCATIONS.productPage },
  });
  expectEvent({
    events: added,
    event: ANALYTICS_EVENTS.viewCart,
    matches: { location: LOCATIONS.cart },
  });
  if (addToCart) expectItems({ pushed: addToCart });
  check({
    isOk: addToCart?.ecommerce?.items[0]?.item_id === viewed?.item_id,
    pass: "add_to_cart names the viewed variant",
    fail: `add_to_cart item ${addToCart?.ecommerce?.items[0]?.item_id} ≠ viewed ${viewed?.item_id}`,
  });

  if (!viewed || !view?.page_location) return undefined;

  return { item: viewed, path: new URL(view.page_location).pathname };
}

/** "+" and "−" in the open cart, then "Continuar con el pago". */
async function walkCart({
  productItem,
}: {
  productItem: AnalyticsItemPush | undefined;
}): Promise<void> {
  await agentBrowser(["click", 'button[aria-label="Aumentar cantidad"]']);
  await agentBrowser(["wait", "4000"]);

  console.log("\nCart: one more:");
  const plus = expectEvent({
    events: await readNewEvents(),
    event: ANALYTICS_EVENTS.addToCart,
    matches: { location: LOCATIONS.cart },
  });
  if (plus) expectItems({ pushed: plus, quantity: 1 });

  await agentBrowser(["click", 'button[aria-label="Reducir cantidad"]']);
  await agentBrowser(["wait", "4000"]);

  console.log("\nCart: one less:");
  const minus = expectEvent({
    events: await readNewEvents(),
    event: ANALYTICS_EVENTS.removeFromCart,
    matches: { location: LOCATIONS.cart },
  });
  if (minus) expectItems({ pushed: minus, quantity: 1 });
  check({
    isOk: minus?.ecommerce?.items[0]?.item_id === productItem?.item_id,
    pass: "remove_from_cart names the same variant",
    fail: `remove_from_cart item ${minus?.ecommerce?.items[0]?.item_id} ≠ ${productItem?.item_id}`,
  });

  console.log("\nCart: Continuar con el pago:");
  const checkout = await clickTowardsCheckout({
    selector: 'form button[type="submit"]',
  });
  expectEvent({
    events: checkout,
    event: ANALYTICS_EVENTS.checkoutClick,
    matches: { route: CHECKOUT_ROUTES.cart, location: LOCATIONS.cart },
  });
}

/** "Comprar ahora" on the product page: the route that skips the cart. */
async function walkBuyNow({
  productPath,
}: {
  productPath: string | undefined;
}): Promise<void> {
  if (!productPath) {
    failures.push("buy now: skipped, no product page was reached");
    console.error("\n  ✗ Comprar ahora skipped: no product page was reached");
    return;
  }

  // A fresh load of the product page: the checkout redirect was aborted, and
  // the browser may be anywhere. The cart stays closed on a fresh load.
  await openPage(productPath);

  console.log("\nProduct page: Comprar ahora:");
  const buyNow = await clickTowardsCheckout({
    selector: 'main button[aria-label="Comprar ahora"]',
  });
  expectEvent({
    events: buyNow,
    event: ANALYTICS_EVENTS.checkoutClick,
    matches: { route: CHECKOUT_ROUTES.buyNow, location: LOCATIONS.productPage },
  });
  expectNoEvent({ events: buyNow, event: ANALYTICS_EVENTS.checkoutError });
}

async function walkContact(): Promise<void> {
  await openPage("/contacto");

  // Keep the mailto: from opening a mail client; the handler still runs.
  await evaluate(
    `(() => { document.addEventListener("click", e => e.preventDefault(), true); return JSON.stringify("ok"); })()`
  );
  await agentBrowser(["click", 'main a[href^="mailto:"]']);
  await agentBrowser(["wait", "500"]);

  console.log("\nContact page: the email link:");
  expectEvent({
    events: await readNewEvents(),
    event: ANALYTICS_EVENTS.contactClick,
    matches: { location: LOCATIONS.contactPage, page_type: "contact" },
  });
}

// ---------------------------------------------------------------------------
// Browser

async function agentBrowser(
  commandArgs: string[],
  stdin?: string
): Promise<string> {
  const proc = Bun.spawn(
    ["bunx", "agent-browser", "--session", SESSION, ...commandArgs],
    {
      stdin: stdin ? new TextEncoder().encode(stdin) : "ignore",
      stdout: "pipe",
      stderr: "pipe",
    }
  );

  const [stdout, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    proc.exited,
  ]);

  if (exitCode !== 0) {
    const stderr = await new Response(proc.stderr).text();
    throw new Error(
      `agent-browser ${commandArgs.join(" ")} failed:\n${stderr || stdout}`
    );
  }

  return stdout;
}

/**
 * Runs JS in the page and parses what it returned. Two unwraps: the script
 * hands back a JSON string, and the CLI prints that string JSON-quoted on
 * its last line.
 */
async function evaluate<T>(script: string): Promise<T> {
  const raw = await agentBrowser(["eval", "--stdin"], script);
  const lastLine = raw.trim().split("\n").at(-1) ?? "";

  return JSON.parse(JSON.parse(lastLine)) as T;
}

/** A full page load: the dataLayer starts over, and so does the cursor. */
async function openPage(path: string): Promise<void> {
  // "load", not "networkidle": the product page's preview keeps the network
  // busy long after the page is usable.
  await agentBrowser(["open", `${BASE_URL}${path}`]);
  await agentBrowser(["wait", "--load", "load"]);
  await agentBrowser(["wait", "1000"]);
  cursor = 0;
}

/**
 * The site's events pushed since the last read, with two facts only the page
 * can tell: which label keys the push left out entirely (JSON drops
 * `undefined`, so "absent" and "reset" look the same out here), and whether
 * the push before it cleared `ecommerce`.
 */
async function readNewEvents(): Promise<TrackedEvent[]> {
  const all = await evaluate<TrackedEvent[]>(
    `(() => {
       const keys = ${JSON.stringify(LABEL_KEYS)};
       const dl = window.dataLayer || [];
       const out = [];
       dl.forEach((e, i) => {
         if (!e || typeof e.event !== "string" || e.event.startsWith("gtm.")) return;
         const prev = dl[i - 1];
         out.push({
           ...e,
           missingKeys: keys.filter(k => !Object.prototype.hasOwnProperty.call(e, k)),
           isClearedBefore: Boolean(prev && !("event" in prev) && prev.ecommerce === null),
         });
       });
       return JSON.stringify(out);
     })()`
  );

  const fresh = all.slice(cursor);
  cursor = all.length;

  for (const pushed of fresh) expectCleanPush(pushed);

  return fresh;
}

/**
 * Clicks something that heads to Shopify checkout and returns the events it
 * pushed. The redirect is aborted (CHECKOUT_HOSTS), but an aborted
 * navigation can still replace the page with an error page and take the
 * dataLayer with it — so every push is mirrored into sessionStorage first,
 * which survives, and read back from there.
 */
async function clickTowardsCheckout({
  selector,
}: {
  selector: string;
}): Promise<TrackedEvent[]> {
  const before = cursor;
  await evaluate(
    `(() => {
       const keys = ${JSON.stringify(LABEL_KEYS)};
       const dl = window.dataLayer;
       const push = dl.push.bind(dl);
       dl.push = (...entries) => {
         const result = push(...entries);
         try {
           const mirror = dl.map((e, i) => {
             const prev = dl[i - 1];
             return e && typeof e.event === "string" && !e.event.startsWith("gtm.")
               ? { ...e,
                   missingKeys: keys.filter(k => !Object.prototype.hasOwnProperty.call(e, k)),
                   isClearedBefore: Boolean(prev && !("event" in prev) && prev.ecommerce === null) }
               : null;
           }).filter(Boolean);
           sessionStorage.setItem("fc-smoke", JSON.stringify(mirror));
         } catch (e) {}
         return result;
       };
       return JSON.stringify("ok");
     })()`
  );

  await agentBrowser(["click", selector]);
  await agentBrowser(["wait", "5000"]);

  // An aborted navigation may have left the browser on an error page.
  if (!(await agentBrowser(["get", "url"])).includes(new URL(BASE_URL).host)) {
    await agentBrowser(["back"]);
    await agentBrowser(["wait", "--load", "load"]);
  }

  const mirrored = await evaluate<TrackedEvent[]>(
    `(() => JSON.stringify(JSON.parse(sessionStorage.getItem("fc-smoke") || "[]")))()`
  );
  const fresh = mirrored.slice(before);

  for (const pushed of fresh) expectCleanPush(pushed);

  // Whatever page we are on now has its own dataLayer; start counting there.
  await readNewEvents();

  return fresh;
}

// ---------------------------------------------------------------------------
// Consent

/**
 * The consent default is the dataLayer's very first entry. What it says is
 * covered by src/lib/consent/consent.test.ts; only a browser can tell
 * whether it actually got there first on a real page load.
 */
async function expectConsentDefaultFirst(): Promise<void> {
  const index = await evaluate<number>(
    `(() => JSON.stringify((window.dataLayer || []).findIndex(
       e => e && e[0] === "consent" && e[1] === "default")))()`
  );

  check({
    isOk: index === 0,
    pass: "consent default first in the dataLayer",
    fail:
      index === -1
        ? "consent default never pushed"
        : `consent default at index ${index}, expected 0`,
  });
}

/**
 * Gets the visitor to "everything granted" the way the site offers. With
 * CONSENT_REQUIRED off there is no banner, and the default itself must be
 * granted; with it on, accept the banner and check the update. Follows the
 * flag, so switching it on (15 October 2027) needs no edit here.
 */
async function reachGrantedState(): Promise<void> {
  if (!CONSENT_REQUIRED) {
    const consent = await readConsent("default");
    check({
      isOk: isAllGranted(consent),
      pass: "consent default granted, with no banner",
      fail: `consent default was ${JSON.stringify(consent)}`,
    });
    return;
  }

  await agentBrowser([
    "find",
    "role",
    "button",
    "click",
    "--name",
    "Aceptar todas",
  ]);
  await agentBrowser(["wait", "800"]);

  const consent = await readConsent("update");
  check({
    isOk: isAllGranted(consent),
    pass: "consent update granted after accepting",
    fail: `consent update was ${JSON.stringify(consent)}`,
  });
}

async function readConsent(
  command: "default" | "update"
): Promise<Record<string, string> | null> {
  return evaluate<Record<string, string> | null>(
    `(() => JSON.stringify(((window.dataLayer || []).findLast(
       e => e && e[0] === "consent" && e[1] === "${command}") || [])[2] || null))()`
  );
}

function isAllGranted(consent: Record<string, string> | null): boolean {
  return (
    consent?.ad_storage === "granted" &&
    consent.analytics_storage === "granted" &&
    consent.ad_user_data === "granted" &&
    consent.ad_personalization === "granted"
  );
}

// ---------------------------------------------------------------------------
// Assertions

function check({
  isOk,
  pass,
  fail,
}: {
  isOk: boolean;
  pass: string;
  fail: string;
}): void {
  if (!isOk) {
    failures.push(fail);
    console.error(`  ✗ ${fail}`);
    return;
  }

  console.log(`  ✓ ${pass}`);
}

/** Exactly one matching push among `events`; returns it. */
function expectEvent({
  events,
  event,
  matches = {},
}: {
  events: TrackedEvent[];
  event: string;
  matches?: Partial<TrackedEvent>;
}): TrackedEvent | undefined {
  const found = events.filter(
    (pushed) =>
      pushed.event === event &&
      Object.entries(matches).every(
        ([key, value]) => pushed[key as keyof TrackedEvent] === value
      )
  );
  const described = Object.keys(matches).length
    ? `${event} ${JSON.stringify(matches)}`
    : event;

  if (found.length === 0) {
    const seen = events.map((pushed) => pushed.event).join(", ") || "nothing";
    failures.push(`missing: ${described}`);
    console.error(`  ✗ ${described} — not pushed (saw: ${seen})`);
    return undefined;
  }

  if (found.length > 1) {
    failures.push(`pushed ${found.length}x: ${described}`);
    console.error(
      `  ✗ ${described} — pushed ${found.length} times, expected once`
    );
    return found[0];
  }

  console.log(`  ✓ ${described}`);
  return found[0];
}

function expectNoEvent({
  events,
  event,
}: {
  events: TrackedEvent[];
  event: string;
}): void {
  check({
    isOk: !events.some((pushed) => pushed.event === event),
    pass: `no ${event}`,
    fail: `unexpected ${event}`,
  });
}

/**
 * The two rules every push follows (trackEvent): every label key is present,
 * set or reset to undefined, so nothing leaks from the previous push in
 * GTM's merged model; and ecommerce pushes are preceded by
 * `{ ecommerce: null }` while all others carry `ecommerce: null`.
 * Reported only when broken, to keep the output readable.
 */
function expectCleanPush(pushed: TrackedEvent): void {
  const allowed = ALLOWED_LABELS[pushed.event];
  if (!allowed) {
    failures.push(`undocumented event: ${pushed.event}`);
    console.error(`  ✗ ${pushed.event} is not in docs/tracking-events.md`);
    return;
  }

  if (pushed.missingKeys.length > 0) {
    failures.push(
      `${pushed.event}: labels not reset: ${pushed.missingKeys.join(", ")}`
    );
    console.error(
      `  ✗ ${pushed.event} leaves ${pushed.missingKeys.join(", ")} unset`
    );
  }

  const leaked = LABEL_KEYS.filter(
    (key) => !allowed.includes(key) && pushed[key] !== undefined
  );
  if (leaked.length > 0) {
    failures.push(`${pushed.event}: carries ${leaked.join(", ")}`);
    console.error(
      `  ✗ ${pushed.event} carries ${leaked.join(", ")}, which it never sets`
    );
  }

  if (!pushed.page_type || !pushed.page_location) {
    failures.push(`${pushed.event}: no page_type or page_location`);
    console.error(`  ✗ ${pushed.event} has no page_type or page_location`);
  }

  if (ECOMMERCE_EVENTS.has(pushed.event)) {
    if (!pushed.isClearedBefore) {
      failures.push(`${pushed.event}: not preceded by { ecommerce: null }`);
      console.error(`  ✗ ${pushed.event} not preceded by { ecommerce: null }`);
    }
    return;
  }

  if (pushed.ecommerce !== null) {
    failures.push(`${pushed.event}: ecommerce is not null`);
    console.error(`  ✗ ${pushed.event} carries ecommerce`);
  }
}

/**
 * The item contract (docs/tracking-events.md): numeric variant ID, a price
 * in CLP, `value` = Σ price × quantity; list name and index on list events.
 */
function expectItems({
  pushed,
  listName,
  quantity,
}: {
  pushed: TrackedEvent;
  listName?: string;
  quantity?: number;
}): void {
  const ecommerce = pushed.ecommerce;
  const items = ecommerce?.items ?? [];
  const problems: string[] = [];

  if (!ecommerce || items.length === 0) problems.push("no items");
  if (ecommerce && ecommerce.currency !== "CLP") {
    problems.push(`currency ${ecommerce.currency}`);
  }

  for (const item of items) {
    if (!/^\d+$/.test(item.item_id)) problems.push(`item_id ${item.item_id}`);
    if (!item.item_name) problems.push("no item_name");
    if (!item.item_category) problems.push("no item_category");
    if (typeof item.price !== "number" || item.price <= 0) {
      problems.push(`price ${item.price}`);
    }
    if (quantity !== undefined && item.quantity !== quantity) {
      problems.push(`quantity ${item.quantity}, expected ${quantity}`);
    }
    if (listName !== undefined && item.item_list_name !== listName) {
      problems.push(
        `item_list_name ${item.item_list_name}, expected ${listName}`
      );
    }
    if (listName !== undefined && typeof item.index !== "number") {
      problems.push("no index");
    }
  }

  const total = items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );
  if (ecommerce && ecommerce.value !== total) {
    problems.push(`value ${ecommerce.value} ≠ Σ price × quantity ${total}`);
  }

  check({
    isOk: problems.length === 0,
    pass: `${pushed.event}: ${items.length} item(s), numeric variant IDs, value ${ecommerce?.value} CLP`,
    fail: `${pushed.event} items: ${[...new Set(problems)].join("; ")}`,
  });
}

function isProductionUrl(url: string): boolean {
  const host = new URL(url).hostname;
  return host === "formatoschile.cl" || host === "www.formatoschile.cl";
}
