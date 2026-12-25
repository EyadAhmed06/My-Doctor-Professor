"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

export type Theme = "light" | "dark";
export type ThemePreference = Theme | "system";
type ThemeContextValue = {
  theme: Theme;
  preference: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
  toggleTheme: (origin?: { x: number; y: number }) => void;
};

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void) => { ready: Promise<void>; finished: Promise<void> };
};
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

  // Switches theme with a circular reveal that grows from the toggle. Falls
  // back to an instant switch without View Transitions or with reduced motion.
  const switchTo = (value: ThemePreference, next: Theme, origin?: { x: number; y: number }) => {
    const doc = document as ViewTransitionDocument;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!doc.startViewTransition || still || switching.current || next === theme) { setPreference(value); return; }
    switching.current = true;
    const root = document.documentElement;
    const x = origin?.x ?? innerWidth - 40, y = origin?.y ?? 40;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    root.classList.add("theme-switching");
    root.style.setProperty("--theme-x", `${x}px`);
    root.style.setProperty("--theme-y", `${y}px`);
    const transition = doc.startViewTransition(() => {
      flushSync(() => setPreference(value));
      root.dataset.theme = next;
      root.dataset.themePreference = value;
    });
    transition.ready.then(() => {
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 700, easing: "cubic-bezier(.65,0,.25,1)", pseudoElement: "::view-transition-new(root)" },
      );
    }).catch(() => undefined);
    transition.finished.finally(() => { root.classList.remove("theme-switching"); switching.current = false; });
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

const orbProps = { viewBox: "0 0 24 24", width: "1em", height: "1em", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const TICK = 125;
const wave = (time: number, period: number) => Math.sin((time / period) * Math.PI * 2);

/**
 * Moves the resting sun or moon in tiny steps, eight times a second. At icon
 * size each step is under a quarter of a pixel, so it looks continuous, while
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
        element.querySelectorAll<HTMLElement | SVGElement>(selector).forEach((part) => {
          if (still) part.removeAttribute("style"); else Object.assign(part.style, style);
        });
      const glow = wave(time, 4500);
      set(".theme-halo", { opacity: (.22 + glow * .12).toFixed(3), transform: `scale(${(.98 + glow * .1).toFixed(3)})` });
      set(".theme-sun-body", { transform: `rotate(${((time / 26000) * 360 % 360).toFixed(2)}deg)` });
      set(".theme-moon-body", { transform: `rotate(${(wave(time, 7000) * 8.5).toFixed(2)}deg)` });
      set(".theme-stars", { opacity: (.6 + wave(time, 3600) * .35).toFixed(3) });
    };
    const timer = setInterval(move, TICK);
    return () => clearInterval(timer);
  }, [button]);
}

function SunIcon({ className = "" }: { className?: string }) {
  return <b aria-hidden="true" className={`theme-orb ${className}`}>
    <i className="theme-halo" />
    <svg {...orbProps} className="theme-sun-body">
      <circle cx="12" cy="12" r="4.6" fill="currentColor" fillOpacity=".22" />
      <path d="M12 1.5v2M12 20.5v2M1.5 12h2M20.5 12h2M4.6 4.6 6 6M18 18l1.4 1.4M4.6 19.4 6 18M18 6l1.4-1.4" />
    </svg>
  </b>;
}

function MoonIcon({ className = "" }: { className?: string }) {
  return <b aria-hidden="true" className={`theme-orb ${className}`}>
    <i className="theme-halo" />
    <svg {...orbProps} className="theme-moon-body">
      <path d="M20.5 13.2A8.6 8.6 0 1 1 10.8 3.5a6.7 6.7 0 0 0 9.7 9.7z" fill="currentColor" fillOpacity=".16" />
    </svg>
    <svg {...orbProps} className="theme-stars">
      <circle cx="17.6" cy="5.4" r="1" fill="currentColor" stroke="none" />
      <circle cx="21" cy="8.8" r=".7" fill="currentColor" stroke="none" />
    </svg>
  </b>;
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
