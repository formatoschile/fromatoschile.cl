/// <reference types="bun" />

import { afterEach, describe, expect, mock, test } from "bun:test";

import { runAfterLoadIdle } from "./afterLoadIdle";

const realWindow = globalThis.window;
const realDocument = globalThis.document;

afterEach(() => {
  Object.assign(globalThis, { window: realWindow, document: realDocument });
});

function setupPage({
  readyState,
  hasIdleCallback,
}: {
  readyState: string;
  hasIdleCallback: boolean;
}) {
  const listeners: Record<string, () => void> = {};
  const fakeWindow: Record<string, unknown> = {
    addEventListener: (name: string, handler: () => void) => {
      listeners[name] = handler;
    },
    removeEventListener: (name: string) => {
      delete listeners[name];
    },
  };
  if (hasIdleCallback) {
    fakeWindow.requestIdleCallback = (run: () => void) => {
      run();
      return 1;
    };
    fakeWindow.cancelIdleCallback = () => {};
  }
  Object.assign(globalThis, {
    window: fakeWindow,
    document: { readyState },
  });
  return { listeners };
}

describe("runAfterLoadIdle", () => {
  test("waits for the load event, then runs once on idle", () => {
    const { listeners } = setupPage({
      readyState: "loading",
      hasIdleCallback: true,
    });
    const callback = mock(() => {});

    runAfterLoadIdle({ callback });
    expect(callback).not.toHaveBeenCalled();

    listeners.load?.();
    listeners.load?.();
    expect(callback).toHaveBeenCalledTimes(1);
  });

  test("runs without waiting when the page already loaded", () => {
    setupPage({ readyState: "complete", hasIdleCallback: true });
    const callback = mock(() => {});

    runAfterLoadIdle({ callback });

    expect(callback).toHaveBeenCalledTimes(1);
  });

  test("falls back to setTimeout where requestIdleCallback is missing", async () => {
    setupPage({ readyState: "complete", hasIdleCallback: false });
    const callback = mock(() => {});

    runAfterLoadIdle({ callback, timeoutMs: 5 });
    expect(callback).not.toHaveBeenCalled();

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(callback).toHaveBeenCalledTimes(1);
  });

  test("cancel prevents the callback", () => {
    const { listeners } = setupPage({
      readyState: "loading",
      hasIdleCallback: true,
    });
    const callback = mock(() => {});

    const cancel = runAfterLoadIdle({ callback });
    cancel();

    expect(listeners.load).toBeUndefined();
    expect(callback).not.toHaveBeenCalled();
  });
});
