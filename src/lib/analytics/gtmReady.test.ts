/// <reference types="bun" />

import { afterEach, describe, expect, mock, test } from "bun:test";

import { isGtmPending, waitForGtm } from "./gtmReady";

const realWindow = globalThis.window;

afterEach(() => {
  Object.assign(globalThis, { window: realWindow });
});

function setWindow(fakeWindow: Record<string, unknown>) {
  Object.assign(globalThis, { window: fakeWindow });
  return fakeWindow as { dataLayer?: Record<string, unknown>[] };
}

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
    flush.eventCallback();
    await waiting;
  });

  test("gives up after the timeout when GTM never answers", async () => {
    setWindow({ fcLoadGtm: () => {} });

    await waitForGtm({ timeoutMs: 10 });
  });
});
