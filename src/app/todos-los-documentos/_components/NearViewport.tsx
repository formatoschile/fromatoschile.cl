"use client";

import { useEffect, useRef, useState } from "react";

// How far outside the viewport counts as "near": about one card ahead, so the
// image is usually ready by the time it scrolls in.
const NEAR_MARGIN = "300px";

interface NearViewportProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Renders `children` only once this box is within ~300px of the viewport, and
 * keeps them from then on. The box itself is always rendered, so its size
 * (set via `className`) holds the layout. Used for catalog thumbnails below
 * the first row: browsers widen native `loading="lazy"` thresholds on slow
 * connections and start nearly all images at once, starving the ones the
 * visitor sees first.
 */
export const NearViewport: React.FC<NearViewportProps> = ({
  children,
  className,
}) => {
  const boxRef = useRef<HTMLDivElement>(null);
  const [isNear, setIsNear] = useState(false);

  useEffect(() => {
    const box = boxRef.current;
    if (!box || isNear) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setIsNear(true);
      },
      { rootMargin: NEAR_MARGIN }
    );
    observer.observe(box);

    return () => observer.disconnect();
  }, [isNear]);

  return (
    <div ref={boxRef} className={className}>
      {isNear ? children : null}
    </div>
  );
};
