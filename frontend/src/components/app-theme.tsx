"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import cloudPicture from "./theme-orbs/cloud.webp";
import moonPicture from "./theme-orbs/moon.webp";
import sunPicture from "./theme-orbs/sun.webp";

export type Theme = "light" | "dark";
export type ThemePreference = Theme | "system";
type ThemeContextValue = {
  theme: Theme;
  preference: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
  toggleTheme: (origin?: { x: number; y: number }) => void;
};

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => { ready: Promise<void>; finished: Promise<void>; skipTransition: () => void };
};
// How long the moon or sun is on screen; matches theme-motion.css.
const SKY_MS = 1900;
const ThemeContext = createContext<ThemeContextValue | null>(null);

// Initial render must be identical on the server and during client hydration.
// Browser-only preferences are applied by the effects after hydration, rather
// than changing the theme toggle's icon and accessible name mid-hydration.
function initialPreference(): ThemePreference {
  return "system";
}

function initialTheme(): Theme {
  return "dark";
}

function resolveTheme(preference: ThemePreference): Theme {
  if (preference !== "system") return preference;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference>(initialPreference);
  const [theme, setResolvedTheme] = useState<Theme>(initialTheme);
  // Until the saved preference is read, nothing may write to the page or to
  // storage: doing so would overwrite the visitor's choice with the defaults.
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem("mdp-theme");
    const next = saved === "dark" || saved === "light" || saved === "system" ? saved : initialPreference();
    setPreference(next);
    setResolvedTheme(resolveTheme(next));
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => setResolvedTheme(resolveTheme(preference));
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [preference, ready]);

  useEffect(() => {
    if (!ready) return;
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.themePreference = preference;
    localStorage.setItem("mdp-theme", preference);
  }, [preference, ready, theme]);

  const switching = useRef(false);

  // Fetch the pictures early so the first switch already has them.
  useEffect(() => {
    for (const picture of [moonPicture, sunPicture, cloudPicture]) new Image().src = picture.src;
  }, []);

  // Switches theme with a circular reveal that grows from the toggle.
  // Reduced motion switches instantly.
  const switchTo = (value: ThemePreference, next: Theme, origin?: { x: number; y: number }) => {
    const doc = document as ViewTransitionDocument;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still || switching.current || next === theme) { setPreference(value); return; }
    switching.current = true;
    const root = document.documentElement;
    const x = origin?.x ?? innerWidth - 40, y = origin?.y ?? 40;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    root.classList.add("theme-switching");
    root.style.setProperty("--theme-x", `${x}px`);
    root.style.setProperty("--theme-y", `${y}px`);
    // The dark theme arrives with a moon, stars and a shooting star; the light one
    // with a sun, turning rays and passing clouds.
    const sky = document.createElement("div");
    sky.className = `theme-sky theme-sky-${next === "dark" ? "moon" : "sun"}`;
    sky.setAttribute("aria-hidden", "true");
    for (const part of ["back", "body", "front"]) {
      const layer = document.createElement("i");
      layer.className = `theme-sky-${part}`;
      sky.append(layer);
    }
    const finish = () => { root.classList.remove("theme-switching"); switching.current = false; };
    // Plays the sky on the page itself, from the given moment, then removes it.
    const playLive = (from: number) => {
      sky.classList.add("theme-sky-live");
      for (const animation of sky.getAnimations({ subtree: true })) animation.currentTime = from;
      setTimeout(() => sky.remove(), SKY_MS - from);
    };
    document.querySelectorAll(".theme-sky").forEach((previous) => previous.remove());
    if (!doc.startViewTransition) {
      // Older browsers change colours at once, with the sky passing over the page.
      document.body.append(sky);
      playLive(0);
      setPreference(value);
      setTimeout(finish, 700);
      return;
    }
    const transition = doc.startViewTransition(() => {
      document.body.append(sky);
      flushSync(() => setPreference(value));
      root.dataset.theme = next;
      root.dataset.themePreference = value;
    });
    transition.ready.then(async () => {
      const reveal = root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 1000, easing: "cubic-bezier(.45,.05,.2,1)", pseudoElement: "::view-transition-new(root)" },
      );
      await reveal.finished;
      // A page takes no taps during a view transition, so end it as soon as the
      // colours are in place and let the sky finish its path over the live page.
      const body = document.getAnimations().find((animation) =>
        (animation.effect as KeyframeEffect | null)?.pseudoElement === "::view-transition-new(theme-sky-body)");
      playLive(Math.min(Number(body?.currentTime ?? SKY_MS), SKY_MS));
      transition.skipTransition();
    }).catch(() => undefined);
    transition.finished.finally(() => {
      finish();
      if (!sky.classList.contains("theme-sky-live")) sky.remove();
    });
  };

  const setTheme = (value: ThemePreference) => {
    switchTo(value, resolveTheme(value));
  };
  const toggleTheme = (origin?: { x: number; y: number }) => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    switchTo(next, next, origin);
  };

  return <ThemeContext.Provider value={{ theme, preference, setTheme, toggleTheme }}>{children}</ThemeContext.Provider>;
}

export function useAppTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useAppTheme must be used inside AppThemeProvider");
  return value;
}

const TICK = 125;
const wave = (time: number, period: number) => Math.sin((time / period) * Math.PI * 2);

/**
 * Moves the resting sun or moon in tiny steps, eight times a second. At icon
 * size each step is under half a pixel, so it looks continuous, while
 * an endless CSS animation made Safari redraw the page on every frame.
 */
function useRestingMotion(button: React.RefObject<HTMLButtonElement | null>) {
  useEffect(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const move = () => {
      const root = document.documentElement;
      const element = button.current;
      if (!element || document.hidden || root.classList.contains("theme-switching") || !element.offsetParent) return;
      const still = reduced.matches || root.dataset.reducedMotion === "true";
      const time = performance.now();
      const set = (selector: string, style: { transform?: string; opacity?: string }) =>
        element.querySelectorAll<HTMLElement>(selector).forEach((part) => {
          if (still) part.removeAttribute("style"); else Object.assign(part.style, style);
        });
      const glow = wave(time, 4500);
      set(".theme-halo", { opacity: (.22 + glow * .12).toFixed(3), transform: `scale(${(.98 + glow * .1).toFixed(3)})` });
      set(".theme-sun-body", { transform: `rotate(${((time / 26000) * 360 % 360).toFixed(2)}deg)` });
      set(".theme-moon-body", { transform: `rotate(${(wave(time, 7000) * 8.5).toFixed(2)}deg)` });
    };
    const timer = setInterval(move, TICK);
    return () => clearInterval(timer);
  }, [button]);
}

// The sun and moon are small pictures drawn in the site's gold and violet; see
// theme-motion.css.
function SunIcon({ className = "" }: { className?: string }) {
  return <b aria-hidden="true" className={`theme-orb ${className}`}><i className="theme-halo" /><i className="theme-sun-body" /></b>;
}

function MoonIcon({ className = "" }: { className?: string }) {
  return <b aria-hidden="true" className={`theme-orb ${className}`}><i className="theme-halo" /><i className="theme-moon-body" /></b>;
}

export function ThemeToggle({ compact = false, iconOnly = false }: { compact?: boolean; iconOnly?: boolean }) {
  const { theme, toggleTheme } = useAppTheme();
  const button = useRef<HTMLButtonElement>(null);
  useRestingMotion(button);
  const onClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    toggleTheme({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
  };
  return <button ref={button} type="button" data-theme-state={theme} className={`global-theme-toggle ${compact ? "compact" : ""} ${iconOnly ? "icon-only" : ""}`} onClick={onClick} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`} title={`Use ${theme === "dark" ? "light" : "dark"} theme`}>
    {iconOnly ? (theme === "dark" ? <SunIcon key="sun" className="theme-icon-in" /> : <MoonIcon key="moon" className="theme-icon-in" />) : <><SunIcon className="theme-sun" /><span><i /></span><MoonIcon className="theme-moon" /></>}
  </button>;
}
