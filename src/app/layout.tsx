import type { ReactNode } from "react";
import { Suspense } from "react";
import { Afacad } from "next/font/google";

import { RouteFocus } from "@/components/a11y/RouteFocus";
import { Analytics } from "@/components/Analytics/Analytics";
import { CartProvider } from "@/components/cart/CartContext";
import { CartHydrator } from "@/components/cart/CartHydrator";
import { ConsentProvider } from "@/components/CookieConsent/ConsentContext";
import { JsonLd } from "@/components/JsonLd/JsonLd";
import { Footer } from "@/components/layout/Footer/Footer";
import { Navbar } from "@/components/layout/Navbar/Navbar";
import { ToastContainer } from "@/components/ui/Toast/ToastContainer";
import { ToastProvider } from "@/components/ui/Toast/ToastContext";
import { env } from "@/env";
import { buildGtmSnippet } from "@/lib/analytics/gtm";
import { CONSENT_BOOTSTRAP_SNIPPET } from "@/lib/consent/consent";
import { buildOrganizationJsonLd, buildWebSiteJsonLd } from "@/lib/seo/jsonLd";
import { getCart } from "@/lib/shopify";
import { baseUrl } from "@/lib/utils";

import "./globals.css";

const afacad = Afacad({
  subsets: ["latin"],
  variable: "--font-afacad",
  weight: ["400", "500", "600", "700"],
});

export const metadata = {
  metadataBase: new URL(baseUrl),
  title: {
    default: env.SITE_NAME,
    template: `%s | ${env.SITE_NAME}`,
  },
  robots: {
    follow: true,
    index: true,
  },
  twitter: {
    card: "summary_large_image",
  },
};

interface RootLayoutProps {
  children: ReactNode;
}

const RootLayout: React.FC<RootLayoutProps> = async ({ children }) => {
  // Don't await the fetch — pass the Promise to CartHydrator to resolve.
  const cart = getCart();
  // null when unset (everywhere but Production) or not a valid ID.
  const gtmSnippet = env.NEXT_PUBLIC_GTM_ID
    ? buildGtmSnippet({ containerId: env.NEXT_PUBLIC_GTM_ID })
    : null;

  return (
    <html lang="es-CL" className={afacad.variable}>
      <head>
        {/* Google Consent Mode default — must be the first dataLayer entry
            on every page, before hydration and before any event or tag.
            Source and reasoning: src/lib/consent/consent.ts. */}
        <script
          id="consent-default"
          /* oxlint-disable-next-line react/no-danger -- constant from our own code, no user input; tested in src/lib/consent/consent.test.ts */
          dangerouslySetInnerHTML={{ __html: CONSENT_BOOTSTRAP_SNIPPET }}
        />
        {/* Tag Manager, strictly after the consent default; it queues its
            start event now and downloads gtm.js after load + idle. Production only:
            NEXT_PUBLIC_GTM_ID is unset everywhere else. See
            src/lib/analytics/gtm.ts. */}
        {gtmSnippet ? (
          <script
            id="gtm-loader"
            /* oxlint-disable-next-line react/no-danger -- Google's loader built from a validated container ID; tested in src/lib/analytics/gtm.test.ts */
            dangerouslySetInnerHTML={{ __html: gtmSnippet }}
          />
        ) : null}
      </head>
      <body className="font-main">
        <a
          href="#main-content"
          className="focus:text-ink sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:underline"
        >
          Saltar al contenido principal
        </a>

        <Suspense fallback={null}>
          <RouteFocus />
        </Suspense>
        <JsonLd data={buildOrganizationJsonLd()} />
        <JsonLd data={buildWebSiteJsonLd()} />

        <ToastProvider>
          <ConsentProvider>
            <CartProvider>
              {/* Resolves the cart fetch in its own isolated boundary — a
                slow/cold Shopify response suspends only this (it renders no
                DOM), never Navbar or `children` below, which always render
                immediately regardless of how long this takes. */}
              <Suspense fallback={null}>
                <CartHydrator cartPromise={cart} />
              </Suspense>

              <Navbar />

              <main id="main-content" tabIndex={-1}>
                {children}
              </main>
            </CartProvider>

            <Footer />
          </ConsentProvider>

          <Analytics />

          <ToastContainer />
        </ToastProvider>
      </body>
    </html>
  );
};

export default RootLayout;
