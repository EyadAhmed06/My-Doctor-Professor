"use client";

import { useEffect, useRef } from "react";

/** Teal, blue and violet, as on the rest of the site. */
const COLOURS = {
  dark: { hues: ["73 210 198", "104 142 255", "150 132 255"], body: .4, axon: .2, light: .8 },
  light: { hues: ["20 145 155", "70 110 225", "104 92 225"], body: .3, axon: .22, light: .6 },
};
/** Window area for each neuron, and the most a large screen gets. */
const AREA_EACH = 58_000, MOST = 13;
/** Seconds a point of light takes along an axon, and rests before the next. */
const TRAVEL = 4.5, REST = 7;
/**
 * Time between pictures. The cells move under half a pixel in 50 ms, so that looks
 * continuous. While the page scrolls the cells rest and only its fading behind the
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
type BranchPoint = { x: number; y: number; away: number; half: number };
type Neuron = { x: number; y: number; size: number; reach: number; hue: number; phase: number; branches: BranchPoint[][] };
type Axon = { from: number; to: number; bend: number; delay: number };

/** The same cells on every visit: a small repeatable source of variety. */
function variety(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

/** Places the cells evenly over the window, grows their branches and joins near neighbours. */
function growNeurons(width: number, height: number) {
  const next = variety(4321);
  const count = Math.max(4, Math.min(MOST, Math.round((width * height) / AREA_EACH)));
  const neurons: Neuron[] = [];
  for (let index = 0; index < count; index++) {
    // Of many random places, keep the one furthest from every other cell.
    let place = { x: 0, y: 0 }, room = -1;
    for (let attempt = 0; attempt < 40; attempt++) {
      const x = width * (.04 + next() * .92), y = height * (.06 + next() * .88);
      const nearest = Math.min(1e4, ...neurons.map((other) => Math.hypot(other.x - x, other.y - y)));
      if (nearest > room) { room = nearest; place = { x, y }; }
    }
    const reach = 66 + next() * 34, size = reach * .1;
    const branches: BranchPoint[][] = [];
    const grow = (x: number, y: number, angle: number, length: number, half: number, level: number) => {
      const steps = 11, curl = (next() - .5) * .16, points: BranchPoint[] = [];
      const splits = level < 2 ? 5 + Math.floor(next() * 3) : -1;
      for (let step = 0; step <= steps; step++) {
        const part = step / steps;
        points.push({ x, y, away: Math.hypot(x, y), half: Math.max(.35, half * (1 - part) ** 1.3) });
        if (step === splits) {
          const turn = (next() < .5 ? -1 : 1) * (.45 + next() * .35);
          grow(x, y, angle + turn, length * (.5 + next() * .15), Math.max(.6, half * (1 - part) ** 1.3), level + 1);
        }
        angle += curl + (next() - .5) * .12;
        x += Math.cos(angle) * (length / steps);
        y += Math.sin(angle) * (length / steps);
      }
      branches.push(points);
    };
    const arms = 5 + Math.floor(next() * 2), turn = next() * 6;
    for (let arm = 0; arm < arms; arm++) {
      const angle = turn + (arm / arms) * Math.PI * 2 + (next() - .5) * .4;
      grow(Math.cos(angle) * size * .5, Math.sin(angle) * size * .5, angle, reach * (.75 + next() * .25), size * .5, 0);
    }
    neurons.push({ ...place, size, reach, hue: index % 3, phase: next() * 6, branches });
  }
  const axons: Axon[] = neurons.map((neuron, from) => {
    const near = neurons.map((other, to) => ({ to, distance: Math.hypot(other.x - neuron.x, other.y - neuron.y) }))
      .filter(({ to }) => to !== from).sort((a, b) => a.distance - b.distance);
    return { from, to: near[from % 2].to, bend: (next() < .5 ? -1 : 1) * (.12 + next() * .12), delay: next() * (TRAVEL + REST) };
  });
  // Two cells that chose each other need only one axon.
  return { neurons, axons: axons.filter((axon, index) => !axons.some((other, earlier) => earlier < index && other.from === axon.to && other.to === axon.from)) };
}

/**
 * A few neurons drifting gently behind the home page, passing a point of light
 * from one to the next. They fade out behind text so they never compete with
 * reading, stop while the page is hidden, and stand still when the reader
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
    let neurons: Neuron[] = [], axons: Axon[] = [], grownFor = "";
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
        ({ neurons, axons } = growNeurons(width, height));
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
      const centres = neurons.map(({ x, y, phase }) => ({ x: x + Math.sin(time * .22 + phase) * 5, y: y + Math.cos(time * .18 + phase) * 6 }));
      const arrivals = neurons.map(() => 0);
      const glow = (x: number, y: number, radius: number, hue: string, strength: number) => {
        const light = ink.createRadialGradient(x, y, 0, x, y, radius);
        light.addColorStop(0, `rgb(${hue} / ${strength})`);
        light.addColorStop(.4, `rgb(${hue} / ${strength * .35})`);
        light.addColorStop(1, `rgb(${hue} / 0)`);
        ink.fillStyle = light;
        ink.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      };

      for (const { from, to, bend, delay } of axons) {
        const start = centres[from], end = centres[to];
        const dx = end.x - start.x, dy = end.y - start.y, distance = Math.hypot(dx, dy);
        const sway = bend + Math.sin(time * .25 + delay) * .03;
        const curve = [
          start,
          { x: start.x + dx * .3 - dy * sway, y: start.y + dy * .3 + dx * sway },
          { x: start.x + dx * .7 + dy * sway * .6, y: start.y + dy * .7 - dx * sway * .6 },
          // It stops just short of the next cell, as a synapse does.
          { x: end.x - (dx / distance) * 26, y: end.y - (dy / distance) * 26 },
        ];
        const at = (part: number) => {
          const rest = 1 - part, weights = [rest ** 3, 3 * rest * rest * part, 3 * rest * part * part, part ** 3];
          return { x: curve.reduce((sum, point, i) => sum + point.x * weights[i], 0), y: curve.reduce((sum, point, i) => sum + point.y * weights[i], 0) };
        };
        const hue = colours.hues[neurons[from].hue];
        ink.beginPath();
        ink.moveTo(curve[0].x, curve[0].y);
        ink.bezierCurveTo(curve[1].x, curve[1].y, curve[2].x, curve[2].y, curve[3].x, curve[3].y);
        ink.strokeStyle = `rgb(${hue} / ${colours.axon})`;
        ink.lineWidth = 1.3;
        ink.stroke();
        ink.beginPath();
        ink.arc(curve[3].x, curve[3].y, 2.4, 0, Math.PI * 2);
        ink.fillStyle = `rgb(${hue} / ${colours.axon * 1.6})`;
        ink.fill();

        const moment = (time + delay) % (TRAVEL + REST);
        if (moment < TRAVEL) {
          const eased = moment / TRAVEL, part = eased * eased * (3 - 2 * eased);
          const strength = Math.sin(eased * Math.PI) * colours.light;
          for (let tail = 4; tail >= 0; tail--) {
            const point = at(Math.max(0, part - tail * .022));
            glow(point.x, point.y, 13 - tail * 1.8, hue, strength * (1 - tail * .2) * .8);
          }
        } else if (moment < TRAVEL + 2.4) {
          arrivals[to] = Math.max(arrivals[to], Math.sin(((moment - TRAVEL) / 2.4) * Math.PI));
        }
      }

      neurons.forEach((neuron, index) => {
        const { x, y } = centres[index], hue = colours.hues[neuron.hue], lit = arrivals[index];
        glow(x, y, neuron.reach * .8, hue, colours.body * (.3 + lit * .5));
        // One outline for the cell and all its branches, so nothing overlaps.
        ink.beginPath();
        ink.moveTo(x + neuron.size, y);
        ink.arc(x, y, neuron.size, 0, Math.PI * 2);
        for (const branch of neuron.branches) {
          const spine = branch.map((point) => {
            const drift = Math.sin(time * .45 + neuron.phase + point.away * .025) * point.away * .035;
            return { x: x + point.x - (point.y / (point.away || 1)) * drift, y: y + point.y + (point.x / (point.away || 1)) * drift, half: point.half };
          });
          const side = (i: number, direction: number) => {
            const before = spine[Math.max(0, i - 1)], after = spine[Math.min(spine.length - 1, i + 1)];
            const length = Math.hypot(after.x - before.x, after.y - before.y) || 1;
            return [spine[i].x + ((after.y - before.y) / length) * spine[i].half * direction, spine[i].y - ((after.x - before.x) / length) * spine[i].half * direction] as const;
          };
          ink.moveTo(...side(0, 1));
          for (let i = 1; i < spine.length; i++) ink.lineTo(...side(i, 1));
          for (let i = spine.length - 1; i >= 0; i--) ink.lineTo(...side(i, -1));
          ink.closePath();
        }
        const fill = ink.createRadialGradient(x, y, 0, x, y, neuron.reach);
        fill.addColorStop(0, `rgb(${hue} / ${Math.min(1, colours.body * (1.25 + lit * .6))})`);
        fill.addColorStop(.35, `rgb(${hue} / ${colours.body * (.8 + lit * .4)})`);
        fill.addColorStop(1, `rgb(${hue} / ${colours.body * .22})`);
        ink.fillStyle = fill;
        ink.fill();
        ink.beginPath();
        ink.arc(x - neuron.size * .15, y - neuron.size * .15, neuron.size * .42, 0, Math.PI * 2);
        ink.fillStyle = `rgb(255 255 255 / ${.3 + lit * .4})`;
        ink.fill();
      });
    };

    /** Puts the cells on the page, faded behind the text where it stands now. */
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
      } else if (waited >= pace.resting - 4) {
        // A long pause, such as a hidden tab, must not make the cells jump.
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
