/**
 * useReducedMotion — Detect user's motion preference
 *
 * WCAG 2.1 Success Criterion 2.3.3 (Animation from Interactions)
 *
 * Returns true if the user has enabled "Reduce motion" in their
 * OS settings or in the app's accessibility preferences.
 *
 * Usage:
 *   const prefersReduced = useReducedMotion();
 *   const transition = prefersReduced ? "none" : "all 0.3s ease";
 */
import { useState, useEffect } from "react";

export function useReducedMotion(): boolean {
  const [prefersReduced, setPrefersReduced] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

    const handler = (event: MediaQueryListEvent) => {
      setPrefersReduced(event.matches);
    };

    mediaQuery.addEventListener("change", handler);
    return () => mediaQuery.removeEventListener("change", handler);
  }, []);

  return prefersReduced;
}
