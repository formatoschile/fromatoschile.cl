/**
 * Runs `callback` once the page has finished loading and the main thread is
 * idle, so non-critical work (pdf.js, analytics, session replay) doesn't
 * compete with the content the visitor is waiting for on slow networks.
 *
 * "Idle" is `requestIdleCallback` (with `timeoutMs` as the longest wait), or a
 * plain `setTimeout` of `timeoutMs` where it doesn't exist (Safari). Runs at
 * most once. Returns a function that cancels it; a no-op on the server.
 */
export function runAfterLoadIdle({
  callback,
  timeoutMs = 2000,
}: {
  callback: () => void;
  timeoutMs?: number;
}): () => void {
  if (typeof window === "undefined") return () => {};

  let isCancelled = false;
  let idleHandle: number | null = null;
  let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

  const run = () => {
    if (isCancelled) return;
    isCancelled = true;
    callback();
  };

  const scheduleIdle = () => {
    if (isCancelled) return;
    if (typeof window.requestIdleCallback === "function") {
      idleHandle = window.requestIdleCallback(run, { timeout: timeoutMs });
      return;
    }
    timeoutHandle = setTimeout(run, timeoutMs);
  };

  const isLoaded = document.readyState === "complete";
  if (isLoaded) {
    scheduleIdle();
  } else {
    window.addEventListener("load", scheduleIdle, { once: true });
  }

  return () => {
    isCancelled = true;
    window.removeEventListener("load", scheduleIdle);
    if (idleHandle !== null) window.cancelIdleCallback?.(idleHandle);
    if (timeoutHandle !== null) clearTimeout(timeoutHandle);
  };
}
