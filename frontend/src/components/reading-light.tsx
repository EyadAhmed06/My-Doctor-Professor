"use client";

import { Children, cloneElement, createElement, isValidElement, useEffect, type ReactElement, type ReactNode } from "react";
import { useLocale } from "./locale-provider";

type Block = { element: Element; words: Element[]; top: number; height: number; lit: number; shown: number; speed: number };

/** Where in the window the light falls: words above this line have been read. */
const READING_LINE = .72;

/** Headings light up unhurriedly; a long paragraph goes faster, so it takes about six seconds. */
const wordsPerSecond = (count: number) => Math.min(9, Math.max(4.5, count / 6));

const TEXT = new Set(["h2", "h3", "p", "li", "small", "span"]);
const LEFT_ALONE = new Set(["a", "button", "figure", "svg", "ul", "ol"]);

function split(node: ReactNode, inText: boolean): ReactNode {
  return Children.map(node, (child) => {
    if (typeof child === "string" && inText)
      // Its own element name, so none of the page's rules for spans reach it.
      return child.split(/(\s+)/).map((part, index) => part.trim() ? createElement("mdp-word", { key: index }, part) : part);
    if (!isValidElement(child) || typeof child.type !== "string") return child;
    const element = child as ReactElement<{ children?: ReactNode }>;
    const tag = child.type;
    if (element.props.children === undefined || (LEFT_ALONE.has(tag) && tag !== "ul")) return child;
    return cloneElement(element, undefined, split(element.props.children, inText || TEXT.has(tag)));
  });
}

/** Marks every word of the headings and paragraphs inside, so that ReadingLight can light them. */
export function LitText({ children }: { children: ReactNode }) {
  return <>{split(children, false)}</>;
}

/**
 * Lights the page's words as the reader scrolls to them. This only decides when a
 * word's turn comes; the colour itself is a CSS animation that overlaps with its
 * neighbours', which makes the light move like a wave. Without JavaScript, or with
 * reduced motion, the text is simply normal.
 */
export function ReadingLight() {
  const { locale } = useLocale();

  useEffect(() => {
    const root = document.querySelector(".public-home");
    if (!root || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const groups = new Map<Element, Element[]>();
    for (const word of root.querySelectorAll("mdp-word")) {
      const element = word.closest("h2, h3, p, li") ?? word.parentElement!;
      const group = groups.get(element);
      if (group) group.push(word); else groups.set(element, [word]);
    }
    const blocks: Block[] = [...groups].map(([element, words]) => {
      words.forEach((word) => word.classList.remove("is-lit"));
      return { element, words, top: 0, height: 1, lit: 0, shown: 0, speed: 0 };
    });

    // Positions are measured only when the layout changes, never while scrolling.
    let pageHeight = 0;
    const measure = () => {
      pageHeight = document.documentElement.scrollHeight;
      for (const block of blocks) {
        const box = block.element.getBoundingClientRect();
        block.top = box.top + scrollY;
        block.height = box.height || 1;
      }
    };

    let frame = 0;
    let last = 0;
    const draw = (now: number) => {
      const step = Math.min(.05, Math.max(0, (now - last) / 1000));
      last = now;
      const line = scrollY + innerHeight * READING_LINE;
      const atEnd = scrollY + innerHeight >= pageHeight - 4;
      let moving = false;
      for (const block of blocks) {
        const count = block.words.length;
        const target = atEnd ? count : Math.min(1, Math.max(0, (line - block.top) / block.height)) * count;
        const left = target - block.lit;
        if (!left) { block.speed = 0; continue; }
        const bottom = block.top + block.height - scrollY;
        if (bottom < 0 || block.top > scrollY + innerHeight || Math.abs(left) < .02) {
          // Away from the window there is nothing to watch, so it settles at once.
          block.lit = target;
          block.speed = 0;
        } else {
          // It gathers speed and slows down gently instead of starting and stopping dead.
          // Text that has climbed to the top of the window catches up, so nobody waits to read it.
          const fastest = wordsPerSecond(count) * (bottom < innerHeight * .4 ? 4 : 1);
          const wanted = Math.max(-fastest, Math.min(fastest, left * 3));
          block.speed += (wanted - block.speed) * Math.min(1, step * 5);
          const change = block.speed * step;
          block.lit += Math.abs(change) > Math.abs(left) && change * left > 0 ? left : change;
          moving = true;
        }
        const shown = Math.min(count, Math.max(0, Math.round(block.lit)));
        while (block.shown < shown) block.words[block.shown++].classList.add("is-lit");
        while (block.shown > shown) block.words[--block.shown].classList.remove("is-lit");
      }
      frame = moving ? requestAnimationFrame(draw) : 0;
    };
    const wake = () => {
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(draw);
    };

    // Before the first scroll event, which would otherwise find an unmeasured page.
    measure();
    root.classList.add("is-reading");
    const resized = new ResizeObserver(() => { measure(); wake(); });
    resized.observe(root);
    addEventListener("scroll", wake, { passive: true });
    addEventListener("resize", wake);
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
      removeEventListener("scroll", wake);
      removeEventListener("resize", wake);
      root.classList.remove("is-reading");
    };
  }, [locale]);

  return null;
}
