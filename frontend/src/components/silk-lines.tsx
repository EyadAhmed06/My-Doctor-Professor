"use client";

import { useEffect, useRef } from "react";

/** Two bands of fine lines: where they sit in the window, how far they sway, and where they start. */
const BANDS = [
  { at: .2, sway: 62, phase: 0, lines: 38, gap: 5.2 },
  { at: .86, sway: 53, phase: 2.4, lines: 34, gap: 5 },
];
const COLOURS = {
  dark: { stops: ["73 210 198 / .35", "86 130 255", "134 120 255 / .8"], strength: .55 },
  light: { stops: ["20 145 155 / .35", "70 110 225", "92 92 225 / .8"], strength: .5 },
};
/**
 * Time between pictures. The silk moves under half a pixel in 50 ms, so that looks
 * continuous. While the page scrolls the silk rests and only its fading behind the
 * text is renewed, which costs almost nothing. Devices that cannot hold a smooth
 * page get fewer, coarser pictures.
 */
const PACE = { normal: { resting: 50, scrolling: 16, density: 1.5 }, slow: { resting: 100, scrolling: 33, density: 1 } };
/** The device is slow when this many frames in a row average longer than this. */
const SLOW_FRAMES = 40, SLOW_MS = 26;
/** The text mask is drawn this many times smaller; enlarging it is what softens its edges. */
const MASK_SCALE = 14;
/** How much of the silk disappears behind words. */
const MASK_STRENGTH = .7;
const TEXT = "h1, h2, h3, p, li, blockquote";

type Area = { left: number; top: number; width: number; height: number };

/**
 * Fine silk lines drifting slowly behind the home page. They fade out behind
 * text so they never compete with reading, stop while the page is hidden, and
 * stand still when the reader prefers reduced motion.
 */
export function SilkLines() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const page = canvas?.parentElement;
    const context = canvas?.getContext("2d");
    const mask = document.createElement("canvas");
    const maskContext = mask.getContext("2d");
    const silk = document.createElement("canvas");
    const silkContext = silk.getContext("2d");
    if (!canvas || !page || !context || !maskContext || !silkContext) return;

    const root = document.documentElement;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const isStill = () => reduced.matches || root.dataset.reducedMotion === "true";
    let width = 0, height = 0;
    let areas: Area[] = [];
    let pace = PACE.normal;

    // Sizes and text positions are read only when the layout changes, never while scrolling.
    const measure = () => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const density = Math.min(pace.density, devicePixelRatio || 1);
      const pixelWidth = Math.round(width * density), pixelHeight = Math.round(height * density);
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
        silk.width = pixelWidth;
        silk.height = pixelHeight;
        mask.width = Math.ceil(width / MASK_SCALE);
        mask.height = Math.ceil(height / MASK_SCALE);
      }
      areas = [];
      const range = document.createRange();
      for (const element of page.querySelectorAll(TEXT)) {
        if (element.closest("header")) continue;
        range.selectNodeContents(element);
        const box = range.getBoundingClientRect();
        if (box.width && box.height) areas.push({ left: box.left, top: box.top + scrollY, width: box.width, height: box.height });
      }
    };

    let time = 0, drawnAt = 0, drawnScroll = -1, frame = 0;

    const drawSilk = () => {
      silkContext.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      silkContext.clearRect(0, 0, width, height);
      const { stops, strength } = COLOURS[root.dataset.theme === "light" ? "light" : "dark"];
      const colour = silkContext.createLinearGradient(0, 0, width, 0);
      stops.forEach((stop, index) => colour.addColorStop(index * .5, `rgb(${stop})`));
      silkContext.strokeStyle = colour;
      silkContext.lineWidth = .8;
      const step = Math.max(8, width / 90);
      for (const { at, sway, phase, lines, gap } of BANDS) {
        for (let line = 0; line < lines; line++) {
          const across = line / (lines - 1);
          const middle = Math.sin(across * Math.PI);
          silkContext.globalAlpha = strength * (.25 + .75 * middle * middle);
          silkContext.beginPath();
          for (let x = -step; x <= width + step; x += step) {
            const along = x / width;
            const twist = Math.sin(along * 2.6 + phase + time * .1);
            silkContext.lineTo(x, at * height
              + Math.sin(along * 3.1 + phase + time * .14) * sway
              + (across - .5) * lines * gap * twist
              + Math.sin(along * 5 + across * 2.2 + phase - time * .12) * 13);
          }
          silkContext.stroke();
        }
      }
    };

    /** Puts the silk on the page, faded behind the text where it stands now. */
    const show = () => {
      drawnScroll = scrollY;
      maskContext.setTransform(1 / MASK_SCALE, 0, 0, 1 / MASK_SCALE, 0, 0);
      maskContext.clearRect(0, 0, width + MASK_SCALE, height + MASK_SCALE);
      for (const area of areas) {
        const top = area.top - drawnScroll;
        if (top > height || top + area.height < 0) continue;
        maskContext.fillRect(area.left - 6, top - 4, area.width + 12, area.height + 8);
      }
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.globalAlpha = 1;
      context.globalCompositeOperation = "copy";
      context.drawImage(silk, 0, 0);
      context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      context.globalAlpha = MASK_STRENGTH;
      context.globalCompositeOperation = "destination-out";
      context.drawImage(mask, 0, 0, mask.width * MASK_SCALE, mask.height * MASK_SCALE);
    };
    const draw = () => { drawSilk(); show(); };

    let previous = 0, counted = 0, total = 0;
    const tick = (now: number) => {
      const gap = now - previous;
      previous = now;
      if (pace === PACE.normal && gap < 250) {
        total += gap;
        if (++counted === SLOW_FRAMES) {
          if (total / counted > SLOW_MS) { pace = PACE.slow; measure(); draw(); }
          counted = total = 0;
        }
      }
      const waited = now - drawnAt;
      if (scrollY !== drawnScroll) {
        if (waited >= pace.scrolling - 4) { drawnAt = now; show(); }
      } else if (waited >= pace.resting - 4) {
        // A long pause, such as a hidden tab, must not make the silk jump.
        time += Math.min(120, waited) / 1000;
        drawnAt = now;
        draw();
      }
      frame = requestAnimationFrame(tick);
    };
    const start = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      if (!width || !height) return;
      if (isStill()) draw(); else if (!document.hidden) frame = requestAnimationFrame(tick);
    };
    const scrolled = () => { if (!frame && width) frame = requestAnimationFrame(() => { frame = 0; show(); }); };

    const resized = new ResizeObserver(() => { measure(); if (width && height) draw(); start(); });
    resized.observe(page);
    resized.observe(canvas);
    // Drawn at once, so the theme's circular reveal already shows the new colours.
    const themed = new MutationObserver(() => { if (width && height) draw(); start(); });
    themed.observe(root, { attributes: true, attributeFilter: ["data-theme", "data-reduced-motion"] });
    addEventListener("scroll", scrolled, { passive: true });
    document.addEventListener("visibilitychange", start);
    reduced.addEventListener("change", start);
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
      themed.disconnect();
      removeEventListener("scroll", scrolled);
      document.removeEventListener("visibilitychange", start);
      reduced.removeEventListener("change", start);
    };
  }, []);

  return <canvas ref={canvasRef} className="silk-lines" aria-hidden="true" />;
}
