"use client";

import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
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

function Halo({ id }: { id: string }) {
  return <>
    <defs><radialGradient id={id}><stop offset="0" stopColor="currentColor" stopOpacity=".5" /><stop offset=".45" stopColor="currentColor" stopOpacity=".2" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></radialGradient></defs>
    <circle className="theme-halo" cx="12" cy="12" r="17" fill={`url(#${id})`} stroke="none" />
  </>;
}

const orbProps = { viewBox: "0 0 24 24", width: "1em", height: "1em", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

function SunIcon({ className = "" }: { className?: string }) {
  const id = useId();
  return <svg {...orbProps} className={`theme-orb ${className}`}>
    <Halo id={id} />
    <circle className="theme-sun-core" cx="12" cy="12" r="4.6" fill="currentColor" fillOpacity=".22" />
    <path className="theme-sun-rays" d="M12 1.5v2M12 20.5v2M1.5 12h2M20.5 12h2M4.6 4.6 6 6M18 18l1.4 1.4M4.6 19.4 6 18M18 6l1.4-1.4" />
  </svg>;
}

function MoonIcon({ className = "" }: { className?: string }) {
  const id = useId();
  return <svg {...orbProps} className={`theme-orb ${className}`}>
    <Halo id={id} />
    <path className="theme-moon-body" d="M20.5 13.2A8.6 8.6 0 1 1 10.8 3.5a6.7 6.7 0 0 0 9.7 9.7z" fill="currentColor" fillOpacity=".16" />
    <circle className="theme-star" cx="17.6" cy="5.4" r="1" fill="currentColor" stroke="none" />
    <circle className="theme-star late" cx="21" cy="8.8" r=".7" fill="currentColor" stroke="none" />
  </svg>;
}

export function ThemeToggle({ compact = false, iconOnly = false }: { compact?: boolean; iconOnly?: boolean }) {
  const { theme, toggleTheme } = useAppTheme();
  const onClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    toggleTheme({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
  };
  return <button type="button" data-theme-state={theme} className={`global-theme-toggle ${compact ? "compact" : ""} ${iconOnly ? "icon-only" : ""}`} onClick={onClick} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`} title={`Use ${theme === "dark" ? "light" : "dark"} theme`}>
    {iconOnly ? (theme === "dark" ? <SunIcon key="sun" className="theme-icon-in" /> : <MoonIcon key="moon" className="theme-icon-in" />) : <><SunIcon className="theme-sun" /><span><i /></span><MoonIcon className="theme-moon" /></>}
  </button>;
}
