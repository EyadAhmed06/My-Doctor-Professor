"use client";

import { useEffect } from "react";
import { useLocale } from "./locale-provider";

type Block = { element: Element; words: StaticRange[]; lit: number };

/** Where in the window the light falls: words above this line have been read. */
const READING_LINE = .72;
/** Headings light up unhurriedly; a long paragraph goes faster, so it takes about six seconds. */
const wordsPerSecond = (count: number) => Math.min(9, Math.max(4.5, count / 6));

function collect(root: Element): Block[] {
  const blocks: Block[] = [];
  for (const element of root.querySelectorAll("h2, h3, p, li, .section-heading > span, .section-kicker, .public-goal small")) {
    // The first screen is always lit, and the sample question lights its own words.
    if (element.closest(".public-hero, .live-question-card, .public-nav, .public-footer") || element.querySelector("p, li")) continue;
    const words: StaticRange[] = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode())
      for (const word of (node.nodeValue ?? "").matchAll(/\S+/g))
        words.push(new StaticRange({ startContainer: node, startOffset: word.index, endContainer: node, endOffset: word.index + word[0].length }));
    if (words.length) blocks.push({ element, words, lit: 0 });
  }
  return blocks;
}

/**
 * Lights the page's words as the reader scrolls to them. It paints with the CSS
 * Custom Highlight API, so the text itself is never split or changed; browsers
 * without it, and people who prefer reduced motion, simply see normal text.
 */
export function ReadingLight() {
  const { locale } = useLocale();

  useEffect(() => {
    const root = document.querySelector(".public-home");
    if (!root || typeof Highlight === "undefined" || !CSS.highlights || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ahead = new Highlight();
    const current = new Highlight();
    const next = new Highlight();
    current.priority = next.priority = 1;
    const blocks = collect(root);
    let frame = 0;
    let last = 0;

    const draw = (now: number) => {
      const step = Math.min(.05, (now - last) / 1000);
      last = now;
      let moving = false;
      const line = innerHeight * READING_LINE;
      const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 4;
      const boxes = blocks.map(({ element }) => element.getBoundingClientRect());
      current.clear();
      next.clear();
      blocks.forEach((block, index) => {
        const { top, bottom, height } = boxes[index];
        const count = block.words.length;
        const target = atEnd ? count : Math.round(Math.min(1, Math.max(0, (line - top) / (height || 1))) * count);
        const before = Math.round(block.lit);
        // Away from the window there is nothing to watch, so it settles at once.
        if (bottom < 0 || top > innerHeight) block.lit = target;
        else {
          // Text that has climbed to the top of the window catches up, so nobody waits to read it.
          const pace = wordsPerSecond(count) * (bottom < innerHeight * .4 ? 4 : 1);
          const speed = step * pace;
          block.lit += Math.max(-speed, Math.min(speed, target - block.lit));
        }
        const after = Math.round(block.lit);
        for (let word = before; word < after; word++) ahead.delete(block.words[word]);
        for (let word = after; word < before; word++) ahead.add(block.words[word]);
        if (block.lit !== target) moving = true;
        if (after > 0 && after < count) {
          for (const word of block.words.slice(Math.max(0, after - 2), after)) current.add(word);
          for (const word of block.words.slice(after, after + 2)) next.add(word);
        }
      });
      frame = moving ? requestAnimationFrame(draw) : 0;
    };
    const wake = () => {
      if (frame) return;
      last = performance.now();
      frame = requestAnimationFrame(draw);
    };

    for (const block of blocks) for (const word of block.words) ahead.add(word);
    CSS.highlights.set("mdp-ahead", ahead);
    CSS.highlights.set("mdp-current", current);
    CSS.highlights.set("mdp-next", next);
    wake();
    addEventListener("scroll", wake, { passive: true });
    addEventListener("resize", wake);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener("scroll", wake);
      removeEventListener("resize", wake);
      CSS.highlights.delete("mdp-ahead");
      CSS.highlights.delete("mdp-current");
      CSS.highlights.delete("mdp-next");
    };
  }, [locale]);

  return null;
}
