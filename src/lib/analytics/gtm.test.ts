/// <reference types="bun" />

import { afterEach, describe, expect, test } from "bun:test";

import { CONSENT_BOOTSTRAP_SNIPPET } from "@/lib/consent/consent";

import { buildGtmSnippet } from "./gtm";

const realWindow = globalThis.window;
const realDocument = globalThis.document;
const realSetTimeout = globalThis.setTimeout;

afterEach(() => {
  Object.assign(globalThis, {
    window: realWindow,
    document: realDocument,
    setTimeout: realSetTimeout,
  });
});

interface FakePage {
  dataLayer: unknown[];
  inserted: { src: string; async: boolean }[];
  /** Fires the window `load` event. */
  fireLoad: () => void;
  /** Runs the idle callbacks / timers queued so far. */
  runIdle: () => void;
}

/**
 * Runs the layout's two inline scripts, in layout order, on a fake page that
 * is still loading (or already complete) and has (or lacks) requestIdleCallback.
 */
function runLayoutScripts(
  containerId: string,
  { readyState = "loading", hasIdleCallback = true } = {}
): FakePage {
  const inserted: { src: string; async: boolean }[] = [];
  const idleTasks: (() => void)[] = [];
  const listeners: Record<string, () => void> = {};
  const firstScript = {
    parentNode: {
      insertBefore: (script: { src: string; async: boolean }) => {
        inserted.push(script);
      },
    },
  };
  const fakeWindow: Record<string, unknown> = {
    addEventListener: (name: string, handler: () => void) => {
      listeners[name] = handler;
    },
  };
  if (hasIdleCallback) {
    fakeWindow.requestIdleCallback = (task: () => void) => {
      idleTasks.push(task);
    };
  }
  Object.assign(globalThis, {
    window: fakeWindow,
    // The snippet reaches setTimeout as a global.
    setTimeout: (task: () => void) => {
      idleTasks.push(task);
    },
    document: {
      cookie: "",
      readyState,
      getElementsByTagName: () => [firstScript],
      createElement: () => ({ src: "", async: false }),
    },
  });

  // oxlint-disable-next-line no-new-func -- executing our own snippets, as the browser does
  new Function(CONSENT_BOOTSTRAP_SNIPPET)();
  // oxlint-disable-next-line no-new-func -- ditto
  new Function(buildGtmSnippet({ containerId }) ?? "")();

  const { window: page } = globalThis as unknown as {
    window: { dataLayer: unknown[] };
  };
  return {
    dataLayer: page.dataLayer,
    inserted,
    fireLoad: () => listeners.load?.(),
    runIdle: () => {
      for (const task of idleTasks.splice(0)) task();
    },
  };
}

describe("buildGtmSnippet", () => {
  test("loads the container asynchronously from Google after load and idle", () => {
    const page = runLayoutScripts("GTM-WQN2XMW4");

    page.runIdle();
    expect(page.inserted).toEqual([]);

    page.fireLoad();
    expect(page.inserted).toEqual([]);

    page.runIdle();
    expect(page.inserted).toEqual([
      {
        src: "https://www.googletagmanager.com/gtm.js?id=GTM-WQN2XMW4",
        async: true,
      },
    ]);
  });

  test("goes straight to idle when the page already loaded", () => {
    const page = runLayoutScripts("GTM-WQN2XMW4", { readyState: "complete" });

    page.runIdle();

    expect(page.inserted).toHaveLength(1);
  });

  test("falls back to a timer where requestIdleCallback is missing", () => {
    const page = runLayoutScripts("GTM-WQN2XMW4", {
      readyState: "complete",
      hasIdleCallback: false,
    });

    page.runIdle();

    expect(page.inserted).toHaveLength(1);
  });

  test("the dataLayer is ready before GTM downloads", () => {
    const page = runLayoutScripts("GTM-WQN2XMW4");

    expect(page.inserted).toEqual([]);
    expect(page.dataLayer.at(-1)).toMatchObject({ event: "gtm.js" });
  });

  test("the consent default comes before GTM's start event", () => {
    const { dataLayer } = runLayoutScripts("GTM-WQN2XMW4");

    const first = Array.from(dataLayer[0] as ArrayLike<unknown>);
    expect(first.slice(0, 2)).toEqual(["consent", "default"]);
    expect(dataLayer.at(-1)).toMatchObject({ event: "gtm.js" });
  });

  test.each(["", "G-JTP6VGESGM", "GTM-abc", "GTM-1'); alert(1); ('"])(
    "refuses %p without throwing — no GTM rather than a broken page",
    (containerId) => {
      expect(buildGtmSnippet({ containerId })).toBeNull();
    }
  );
});
