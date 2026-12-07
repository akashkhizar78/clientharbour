import { useEffect, useState } from "react";

export type ThemeKey = "harbour" | "nord" | "catppuccin" | "rosepine";

export const THEMES: { key: ThemeKey; label: string; credit: string; swatches: string[] }[] = [
  { key: "harbour", label: "Harbour", credit: "ClientHarbour default", swatches: ["#0a1a2f", "#0369a1", "#38bdf8", "#edf2f8"] },
  { key: "nord", label: "Nord", credit: "Based on Nord by Arctic Ice Studio", swatches: ["#2e3440", "#5e81ac", "#88c0d0", "#eceff4"] },
  { key: "catppuccin", label: "Catppuccin", credit: "Based on Catppuccin Latte", swatches: ["#4c4f69", "#8839ef", "#1e66f5", "#eff1f5"] },
  { key: "rosepine", label: "Rosé Pine", credit: "Based on Rosé Pine Dawn", swatches: ["#191724", "#286983", "#907aa9", "#faf4ed"] },
];

const STORAGE_KEY = "ch_theme";

/** The user's own choice, if they picked one on this device. */
export function storedTheme(): ThemeKey | null {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return THEMES.some((t) => t.key === v) ? (v as ThemeKey) : null;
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

export function applyTheme(key: ThemeKey) {
  document.documentElement.dataset.theme = key;
  window.dispatchEvent(new Event("ch:theme"));
  const meta = document.querySelector('meta[name="theme-color"]');
  const side = getComputedStyle(document.documentElement).getPropertyValue("--side-from").trim();
  if (meta && side) meta.setAttribute("content", side);
}

function readChartColors() {
  const css = getComputedStyle(document.documentElement);
  return {
    c1: css.getPropertyValue("--chart-1").trim() || "#257de0",
    c2: css.getPropertyValue("--chart-2").trim() || "#f47230",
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
