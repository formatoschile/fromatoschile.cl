/// <reference types="bun" />

import { afterEach, describe, expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";

import { GTM_FLUSH_EVENT, isGtmPending, waitForGtm } from "./gtmReady";

const realWindow = globalThis.window;

afterEach(() => {
  Object.assign(globalThis, { window: realWindow });
});

function setWindow(fakeWindow: Record<string, unknown>) {
  Object.assign(globalThis, { window: fakeWindow });
  return fakeWindow as { dataLayer?: Record<string, unknown>[] };
}

describe("GTM_FLUSH_EVENT", () => {
  test("matches no event trigger of the GTM container", () => {
    const container = JSON.parse(
      readFileSync(
        new URL("../../../docs/gtm/container-v2.json", import.meta.url),
        "utf8"
      )
    ) as unknown;
    // Every `^...$`-style regex the container's triggers match events with.
    const patterns = [
      ...JSON.stringify(container).matchAll(/"value":\s*"(\^[^"]*)"/g),
    ].map((match) => JSON.parse(`"${match[1]}"`) as string);

    expect(patterns.length).toBeGreaterThan(0);
    for (const pattern of patterns) {
      expect(new RegExp(pattern).test(GTM_FLUSH_EVENT)).toBe(false);
    }
  });
});

describe("waitForGtm", () => {
  test("resolves at once when GTM is not in use", async () => {
    setWindow({});

    expect(isGtmPending()).toBe(false);
    await waitForGtm();
  });

  test("resolves at once when GTM already ran", async () => {
    setWindow({ fcLoadGtm: () => {}, google_tag_manager: {} });

    expect(isGtmPending()).toBe(false);
    await waitForGtm();
  });

  test("injects GTM and resolves when GTM calls back", async () => {
    const load = mock(() => {});
    const page = setWindow({ fcLoadGtm: load });

    const waiting = waitForGtm({ timeoutMs: 5000 });
    expect(load).toHaveBeenCalledTimes(1);

    const flush = page.dataLayer?.at(-1) as { eventCallback: () => void };
    expect(page.dataLayer?.at(-1)?.event).toBe(GTM_FLUSH_EVENT);
    flush.eventCallback();
    await waiting;
  });

  test("gives up after the timeout when GTM never answers", async () => {
    setWindow({ fcLoadGtm: () => {} });

    await waitForGtm({ timeoutMs: 10 });
  });
});
