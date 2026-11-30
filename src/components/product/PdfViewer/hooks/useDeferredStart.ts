import { useEffect, useState } from "react";

import { runAfterLoadIdle } from "@/lib/utils/afterLoadIdle";

// Events that mean the visitor is about to use the viewer.
const INTERACTION_EVENTS = [
  "pointerdown",
  "pointerenter",
  "focusin",
  "keydown",
];

/**
 * Turns true when it's time to start the heavy work behind a viewer: right
 * away if `isImmediate`, otherwise once the page has loaded and is idle, or as
 * soon as the visitor interacts with `elementRef`, whichever comes first.
 * Never goes back to false.
 */
export const useDeferredStart = ({
  elementRef,
  isImmediate,
}: {
  elementRef: React.RefObject<HTMLElement | null>;
  isImmediate: boolean;
}): boolean => {
  const [isStarted, setIsStarted] = useState(false);

  useEffect(() => {
    if (isImmediate || isStarted) return;

    const element = elementRef.current;
    const start = () => setIsStarted(true);

    const cancelIdle = runAfterLoadIdle({ callback: start });
    for (const name of INTERACTION_EVENTS) {
      element?.addEventListener(name, start, { passive: true, once: true });
    }

    return () => {
      cancelIdle();
      for (const name of INTERACTION_EVENTS) {
        element?.removeEventListener(name, start);
      }
    };
  }, [elementRef, isImmediate, isStarted]);

  return isImmediate || isStarted;
};
