"use client";

import { useEffect, useRef } from "react";

/** From the cell outwards: violet, blue, teal, as on the rest of the site. */
const COLOURS = {
  dark: { hues: ["160 140 255", "104 142 255", "73 210 198"], branch: .62, glow: .3, net: .2, light: .9 },
  light: { hues: ["104 92 225", "70 110 225", "20 145 155"], branch: .5, glow: .2, net: .22, light: .65 },
};
/** Seconds a point of light takes from the tip of a branch to the cell, and rests before the next. */
const TRAVEL = 5, REST = 2.5;
/**
 * Time between pictures. The branches move under half a pixel in 50 ms, so that looks
 * continuous. While the page scrolls they rest and only their fading behind the
 * text is renewed, which costs almost nothing. Devices that cannot hold a smooth
 * page get fewer, coarser pictures.
 */
const PACE = { normal: { resting: 50, scrolling: 16, density: 1.5 }, slow: { resting: 100, scrolling: 33, density: 1 } };
/** The device is slow when this many frames in a row average longer than this. */
const SLOW_FRAMES = 40, SLOW_MS = 26;
/** The text mask is drawn this many times smaller; enlarging it is what softens its edges. */
const MASK_SCALE = 14;
/** How much of the picture disappears behind words. */
const MASK_STRENGTH = .7;
const TEXT = "h1, h2, h3, p, li, blockquote, .section-kicker, .public-eyebrow, .public-nav a, .public-nav button";

type Area = { left: number; top: number; width: number; height: number };
type Point = { x: number; y: number; away: number };
type Branch = { points: Point[]; thickness: number; level: number; parent: Branch | null };
type Neuron = { x: number; y: number; size: number; reach: number; levels: Branch[][]; routes: Point[][] };
type Net = { dots: { x: number; y: number; size: number }[]; threads: { from: number; to: number; bend: number }[] };

/** The same picture on every visit: a small repeatable source of variety. */
function variety(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/** One neuron on the right edge of the window, its branches reaching into the page. */
function growNeuron(width: number, height: number): Neuron {
  const next = variety(77);
  const reach = Math.min(width * .72, height * .42, 430);
  const levels: Branch[][] = [], tips: Branch[] = [];
  const grow = (x: number, y: number, angle: number, length: number, thickness: number, level: number, last: number, away: number, parent: Branch | null) => {
    const points = [{ x, y, away }], steps = 6, curl = (next() - .5) * .13;
    for (let step = 0; step < steps; step++) {
      angle += curl + (next() - .5) * .16;
      x += Math.cos(angle) * (length / steps);
      y += Math.sin(angle) * (length / steps);
      away += length / steps;
      points.push({ x, y, away });
    }
    const branch = { points, thickness, level, parent };
    (levels[level] ??= []).push(branch);
    if (level === last) { tips.push(branch); return; }
    for (const side of [-.5, .5]) {
      grow(x, y, angle + side * .62 * (.75 + next() * .6) + (next() - .5) * .2, length * (.74 + next() * .18), thickness * .7, level + 1, last, away, branch);
    }
  };
  for (const [angle, share, last] of [[-2.2, 1, 6], [2.75, .62, 5], [-1.45, .6, 4], [1.85, .6, 4]]) {
    grow(0, 0, angle, reach * .25 * share, reach * .017 * (.5 + share * .5), 0, last, 0, null);
  }
  const routes = tips.map((tip) => {
    const route: Point[] = [];
    for (let branch: Branch | null = tip; branch; branch = branch.parent) route.push(...branch.points.slice().reverse());
    return route;
  });
  return { x: width - reach * .03, y: height * .635, size: reach * .042, reach, levels, routes };
}

/** A few still dots and threads for the rest of the window, clear of the neuron. */
function spinNet(width: number, height: number, neuron: Neuron): Net {
  const next = variety(4321);
  const count = Math.max(7, Math.min(16, Math.round((width * height) / 62_000)));
  const dots: Net["dots"] = [];
  for (let index = 0; index < count; index++) {
    // Of many random places, keep the one furthest from everything else.
    let place = { x: 0, y: 0 }, room = -1;
    for (let attempt = 0; attempt < 40; attempt++) {
      const x = width * next(), y = height * next();
      const nearest = Math.min(Math.hypot(neuron.x - x, neuron.y - y) - neuron.reach * .7, ...dots.map((dot) => Math.hypot(dot.x - x, dot.y - y)));
      if (nearest > room) { room = nearest; place = { x, y }; }
    }
    if (room > 0) dots.push({ ...place, size: 1.3 + next() ** 2 * 1.8 });
  }
  const threads: Net["threads"] = [];
  dots.forEach((dot, from) => {
    const near = dots.map((other, to) => ({ to, distance: Math.hypot(other.x - dot.x, other.y - dot.y) }))
      .filter(({ to }) => to !== from).sort((a, b) => a.distance - b.distance).slice(0, 2);
    for (const { to } of near) {
      if (!threads.some((thread) => thread.from === to && thread.to === from)) threads.push({ from, to, bend: (next() - .5) * .4 });
    }
  });
  return { dots, threads };
}

/**
 * One neuron at the side of the home page. Its branches sway gently and now and
 * then a point of light runs along one to the cell; the rest of the page has only
 * a few still, faint threads. It fades out behind text so it never competes with
 * reading, stops while the page is hidden, and stands still when the reader
 * prefers reduced motion.
 */
export function NeuronField() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const page = canvas?.parentElement;
    const context = canvas?.getContext("2d");
    const mask = document.createElement("canvas");
    const maskContext = mask.getContext("2d");
    const field = document.createElement("canvas");
    const ink = field.getContext("2d");
    if (!canvas || !page || !context || !maskContext || !ink) return;

    const root = document.documentElement;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const isStill = () => reduced.matches || root.dataset.reducedMotion === "true";
    let width = 0, height = 0;
    let areas: Area[] = [];
    let neuron = growNeuron(1, 1), net: Net = { dots: [], threads: [] }, grownFor = "";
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
        field.width = pixelWidth;
        field.height = pixelHeight;
        mask.width = Math.ceil(width / MASK_SCALE);
        mask.height = Math.ceil(height / MASK_SCALE);
      }
      if (width && height && grownFor !== `${width}x${height}`) {
        grownFor = `${width}x${height}`;
        neuron = growNeuron(width, height);
        net = spinNet(width, height, neuron);
      }
      areas = [];
      const range = document.createRange();
      for (const element of page.querySelectorAll(TEXT)) {
        range.selectNodeContents(element);
        const box = range.getBoundingClientRect();
        if (box.width && box.height) areas.push({ left: box.left, top: box.top + scrollY, width: box.width, height: box.height });
      }
    };

    let time = 0, drawnAt = 0, drawnScroll = -1, frame = 0;

    const drawField = () => {
      ink.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      ink.clearRect(0, 0, width, height);
      const colours = COLOURS[root.dataset.theme === "light" ? "light" : "dark"];
      const glow = (x: number, y: number, radius: number, hue: string, strength: number) => {
        const light = ink.createRadialGradient(x, y, 0, x, y, radius);
        light.addColorStop(0, `rgb(${hue} / ${strength})`);
        light.addColorStop(.4, `rgb(${hue} / ${strength * .35})`);
        light.addColorStop(1, `rgb(${hue} / 0)`);
        ink.fillStyle = light;
        ink.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      };

      ink.beginPath();
      for (const { from, to, bend } of net.threads) {
        const a = net.dots[from], b = net.dots[to];
        ink.moveTo(a.x, a.y);
        ink.quadraticCurveTo((a.x + b.x) / 2 - (b.y - a.y) * bend, (a.y + b.y) / 2 + (b.x - a.x) * bend, b.x, b.y);
      }
      ink.strokeStyle = `rgb(${colours.hues[1]} / ${colours.net})`;
      ink.lineWidth = .8;
      ink.stroke();
      net.dots.forEach(({ x, y, size }, index) => {
        const hue = colours.hues[index % 3];
        glow(x, y, size * 6, hue, colours.net);
        ink.beginPath();
        ink.arc(x, y, size, 0, Math.PI * 2);
        ink.fillStyle = `rgb(${hue} / ${colours.net * 2.4})`;
        ink.fill();
      });

      const { x: cellX, y: cellY, size, reach, levels, routes } = neuron;
      // The further from the cell, the more a branch sways.
      const place = ({ x, y, away }: Point) => {
        const drift = away * .03;
        return [cellX + x + Math.sin(time * .5 + away * .012) * drift, cellY + y + Math.cos(time * .42 + away * .014) * drift * .8] as const;
      };
      const round = Math.floor(time / (TRAVEL + REST)), moment = time - round * (TRAVEL + REST);
      const lit = moment < TRAVEL ? 0 : Math.sin(((moment - TRAVEL) / REST) * Math.PI);

      glow(cellX, cellY, reach * .75, colours.hues[0], colours.glow * (.55 + lit * .3));
      const fade = ink.createRadialGradient(cellX, cellY, 0, cellX, cellY, reach);
      fade.addColorStop(0, `rgb(${colours.hues[0]} / ${colours.branch})`);
      fade.addColorStop(.5, `rgb(${colours.hues[1]} / ${colours.branch * .75})`);
      fade.addColorStop(1, `rgb(${colours.hues[2]} / ${colours.branch * .5})`);
      ink.strokeStyle = fade;
      ink.lineCap = ink.lineJoin = "round";
      for (const branches of levels) {
        // One stroke for each level, so crossing branches do not darken each other.
        ink.beginPath();
        for (const { points } of branches) points.forEach((point, index) => { if (index) ink.lineTo(...place(point)); else ink.moveTo(...place(point)); });
        ink.lineWidth = Math.max(.6, branches[0].thickness);
        ink.stroke();
      }

      if (moment < TRAVEL) {
        const route = routes[(round * 37 + 5) % routes.length];
        const eased = moment / TRAVEL, part = eased * eased * (3 - 2 * eased);
        const strength = Math.sin(eased * Math.PI) * colours.light;
        for (let tail = 4; tail >= 0; tail--) {
          const spot = Math.max(0, part - tail * .015) * (route.length - 1), index = Math.min(route.length - 2, Math.floor(spot));
          const from = place(route[index]), to = place(route[index + 1]), share = spot - index;
          glow(from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, 15 - tail * 2, colours.hues[2], strength * (1 - tail * .2));
        }
      }

      glow(cellX, cellY, size * 3.4, colours.hues[0], .45 + lit * .35);
      ink.beginPath();
      ink.ellipse(cellX, cellY, size * .85, size * 1.1, -.4, 0, Math.PI * 2);
      const body = ink.createRadialGradient(cellX - size * .3, cellY - size * .35, 0, cellX, cellY, size * 1.1);
      body.addColorStop(0, `rgb(255 255 255 / ${.75 + lit * .25})`);
      body.addColorStop(.45, `rgb(${colours.hues[0]} / .95)`);
      body.addColorStop(1, `rgb(${colours.hues[1]} / .85)`);
      ink.fillStyle = body;
      ink.fill();
    };

    /** Puts the picture on the page, faded behind the text where it stands now. */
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
      context.drawImage(field, 0, 0);
      context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      context.globalAlpha = MASK_STRENGTH;
      context.globalCompositeOperation = "destination-out";
      context.drawImage(mask, 0, 0, mask.width * MASK_SCALE, mask.height * MASK_SCALE);
    };
    const draw = () => { drawField(); show(); };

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
      } else if (root.classList.contains("theme-switching")) {
        // Rest while the theme changes, and carry on from the same moment after it.
        drawnAt = now;
        counted = total = 0;
      } else if (waited >= pace.resting - 4) {
        // A long pause, such as a hidden tab, must not make the branches jump.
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

  return <canvas ref={canvasRef} className="neuron-field" aria-hidden="true" />;
}
