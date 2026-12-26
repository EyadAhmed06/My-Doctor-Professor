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

// How long the moon or sun is on screen; matches theme-motion.css.
const SKY_MS = 1900;
// The new theme's colour spreads over the page, the colours change underneath, then it clears.
const SPREAD_MS = 560;
const CLEAR_MS = 520;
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

  // The choice waiting for the colour to finish spreading; a newer choice replaces it.
  const pending = useRef<ThemePreference | null>(null);
  const switching = useRef(false);

  // Fetch the pictures early so the first switch already has them.
  useEffect(() => {
    for (const picture of [moonPicture, sunPicture, cloudPicture]) new Image().src = picture.src;
  }, []);

  // Everything that moves here is a layer of its own that changes only transform
  // and opacity, so the browser keeps it going even while the page is busy
  // working out its new colours. Reduced motion switches instantly.
  const switchTo = (value: ThemePreference, next: Theme, origin?: { x: number; y: number }) => {
    if (pending.current) { pending.current = value; return; }
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.reducedMotion === "true";
    if (still || switching.current || next === theme) { setPreference(value); return; }
    pending.current = value;
    switching.current = true;
    const root = document.documentElement;
    const x = origin?.x ?? innerWidth - 40, y = origin?.y ?? 40;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    // The dark theme arrives with a moon, stars and a shooting star; the light one
    // with a sun, turning rays and passing clouds.
    const sky = document.createElement("div");
    sky.className = `theme-sky theme-sky-${next === "dark" ? "moon" : "sun"}`;
    sky.setAttribute("aria-hidden", "true");
    sky.style.setProperty("--theme-x", `${x}px`);
    sky.style.setProperty("--theme-y", `${y}px`);
    sky.style.setProperty("--theme-r", `${radius}px`);
    for (const part of ["cover", "back", "body", "front"]) {
      const layer = document.createElement("i");
      layer.className = `theme-sky-${part}`;
      if (part !== "cover") layer.append(document.createElement("i"));
      sky.append(layer);
    }
    document.querySelectorAll(".theme-sky").forEach((previous) => previous.remove());
    document.body.append(sky);
    setTimeout(() => sky.remove(), SKY_MS);

    setTimeout(() => {
      const chosen = pending.current ?? value;
      pending.current = null;
      root.classList.add("theme-switching");
      flushSync(() => setPreference(chosen));
      root.dataset.theme = resolveTheme(chosen);
      root.dataset.themePreference = chosen;
      // Clear the colour only once the page behind it has been drawn again.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        sky.classList.add("theme-sky-clear");
        setTimeout(() => { root.classList.remove("theme-switching"); switching.current = false; }, CLEAR_MS);
      }));
    }, SPREAD_MS);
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
  const onClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    toggleTheme({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
  };
  return <button type="button" data-theme-state={theme} className={`global-theme-toggle ${compact ? "compact" : ""} ${iconOnly ? "icon-only" : ""}`} onClick={onClick} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`} title={`Use ${theme === "dark" ? "light" : "dark"} theme`}>
    {iconOnly ? (theme === "dark" ? <SunIcon key="sun" className="theme-icon-in" /> : <MoonIcon key="moon" className="theme-icon-in" />) : <><SunIcon className="theme-sun" /><span><i /></span><MoonIcon className="theme-moon" /></>}
  </button>;
}
