import { useEffect, useState } from "react";

export type ThemeKey = "ember" | "evergreen" | "midnight" | "aubergine" | "nord" | "rosepine";

export const DEFAULT_THEME: ThemeKey = "ember";

export const THEMES: { key: ThemeKey; label: string; credit: string; swatches: string[] }[] = [
  { key: "ember", label: "Ember", credit: "Coral on ink slate, inspired by HubSpot", swatches: ["#17212b", "#b1431a", "#e8692f", "#f7f4f1"] },
  { key: "evergreen", label: "Evergreen", credit: "Forest green and gold, inspired by Pipedrive", swatches: ["#0d231a", "#126b45", "#f5c84c", "#f2f6f3"] },
  { key: "midnight", label: "Midnight", credit: "Deep navy and cloud cyan, inspired by Salesforce", swatches: ["#031732", "#0f5a87", "#5ec8ef", "#eef2f7"] },
  { key: "aubergine", label: "Aubergine", credit: "Plum, violet and amber", swatches: ["#22152e", "#6531b8", "#ffc266", "#f6f4f9"] },
  { key: "nord", label: "Nord", credit: "Open-source palette by Arctic Ice Studio", swatches: ["#2e3440", "#5e81ac", "#88c0d0", "#eceff4"] },
  { key: "rosepine", label: "Rosé Pine", credit: "Open-source Rosé Pine Dawn", swatches: ["#191724", "#286983", "#907aa9", "#faf4ed"] },
];

/** Earlier theme names, kept so saved choices still work. */
const LEGACY: Record<string, ThemeKey> = { harbour: "midnight", catppuccin: "aubergine" };

export function normalizeTheme(key: string | null | undefined): ThemeKey {
  if (!key) return DEFAULT_THEME;
  if (key in LEGACY) return LEGACY[key];
  return THEMES.some((t) => t.key === key) ? (key as ThemeKey) : DEFAULT_THEME;
}

const STORAGE_KEY = "ch_theme";

/** The user's own choice, if they picked one on this device. */
export function storedTheme(): ThemeKey | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v ? normalizeTheme(v) : null;
  } catch {
    return null;
  }
}

export function saveTheme(key: ThemeKey | null) {
  try {
    if (key) localStorage.setItem(STORAGE_KEY, key);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage can be unavailable (private mode); the theme still applies for this visit */
  }
}

export function applyTheme(theme: string) {
  const key = normalizeTheme(theme);
  document.documentElement.dataset.theme = key;
  window.dispatchEvent(new Event("ch:theme"));
  const meta = document.querySelector('meta[name="theme-color"]');
  const side = getComputedStyle(document.documentElement).getPropertyValue("--side-from").trim();
  if (meta && side) meta.setAttribute("content", side);
}

function readChartColors() {
  const css = getComputedStyle(document.documentElement);
  return {
    c1: css.getPropertyValue("--chart-1").trim() || "#e8692f",
    c2: css.getPropertyValue("--chart-2").trim() || "#1d82b0",
  };
}

/** Chart colours for the active theme (SVG fills need real values, not CSS variables). */
export function useChartColors() {
  const [colors, setColors] = useState(readChartColors);
  useEffect(() => {
    const update = () => setColors(readChartColors());
    window.addEventListener("ch:theme", update);
    return () => window.removeEventListener("ch:theme", update);
  }, []);
  return colors;
}
