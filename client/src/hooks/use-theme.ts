import { useState, useEffect } from "react";

export function useTheme() {
  const [dark, setDark] = useState<boolean>(() => {
    try {
      const s = localStorage.getItem("lynk-theme");
      if (s) return s === "dark";
      return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const el = document.documentElement;
    dark ? el.classList.add("dark") : el.classList.remove("dark");
    try { localStorage.setItem("lynk-theme", dark ? "dark" : "light"); } catch { /* noop */ }
    return () => {
      el.classList.remove("dark");
    };
  }, [dark]);

  return { dark, toggle: () => setDark((d) => !d) };
}
