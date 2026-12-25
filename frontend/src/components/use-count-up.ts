"use client";

import { useEffect, useState } from "react";

/** Counts from zero to the value once; jumps straight there with reduced motion. */
export function useCountUp(value: number, duration = 1100) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (value <= 0 || matchMedia("(prefers-reduced-motion: reduce)").matches) { setShown(value); return; }
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, Math.max(0, now - start) / duration);
      setShown(Math.round(value * (1 - (1 - progress) ** 3)));
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [duration, value]);
  return shown;
}
