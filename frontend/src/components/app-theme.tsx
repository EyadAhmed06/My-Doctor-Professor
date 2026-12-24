"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { FiMoon, FiSun } from "react-icons/fi";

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

export function AppThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference>(initialPreference);
  const [theme, setResolvedTheme] = useState<Theme>(initialTheme);

  useEffect(() => {
    const saved = localStorage.getItem("mdp-theme");
    setPreference(saved === "dark" || saved === "light" || saved === "system" ? saved : initialPreference());
  }, []);

  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => setResolvedTheme(preference === "system" ? (media.matches ? "dark" : "light") : preference);
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [preference]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.themePreference = preference;
    localStorage.setItem("mdp-theme", preference);
  }, [preference, theme]);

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
    const next: Theme = value === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : value;
    switchTo(value, next);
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

export function ThemeToggle({ compact = false, iconOnly = false }: { compact?: boolean; iconOnly?: boolean }) {
  const { theme, toggleTheme } = useAppTheme();
  const onClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    toggleTheme({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
  };
  return <button type="button" data-theme-state={theme} className={`global-theme-toggle ${compact ? "compact" : ""} ${iconOnly ? "icon-only" : ""}`} onClick={onClick} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`} title={`Use ${theme === "dark" ? "light" : "dark"} theme`}>
    {iconOnly ? (theme === "dark" ? <FiSun key="sun" className="theme-icon-in" /> : <FiMoon key="moon" className="theme-icon-in" />) : <><FiSun className="theme-sun" /><span><i /></span><FiMoon className="theme-moon" /></>}
  </button>;
}
