import * as Sentry from "@sentry/nextjs";

import { runAfterLoadIdle } from "@/lib/utils/afterLoadIdle";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.NODE_ENV,

  // 100% in dev, 20% in production
  tracesSampleRate: process.env.NODE_ENV === "development" ? 1.0 : 0.2,

  // Session Replay: 10% of all sessions, 100% of sessions with errors
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1.0,

  // SDK v11 collects bodies, headers, cookies, query params and user info by
  // default; cart/checkout traffic carries customer data, so opt out of all of it.
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
  },
});

// Session Replay is ~75 KB (gzipped) of the SDK that only 10% of sessions (plus error
// sessions) use, so it is not part of the initial bundle: it is imported after
// load + idle and added to the running client, which reads the sample rates
// above when the integration is added. Sentry's `lazyLoadIntegration` was
// ruled out: it fetches from browser.sentry-cdn.com, a third-party script host
// the CSP deliberately doesn't allow. Trade-off: errors in the first seconds,
// before Replay is on, have no replay attached.
runAfterLoadIdle({ callback: loadReplay });

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;

async function loadReplay(): Promise<void> {
  try {
    const { replayIntegration } = await import("@sentry/nextjs");
    Sentry.addIntegration(replayIntegration());
  } catch {
    // Replay is optional: a failed chunk load must not surface as an error.
  }
}
