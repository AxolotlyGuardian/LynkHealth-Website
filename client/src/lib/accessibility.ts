/**
 * Accessibility Utilities
 *
 * Centralized accessibility helpers for WCAG 2.1 AA compliance.
 * Provides:
 * - Skip navigation link management
 * - Focus trap for modals and dialogs
 * - Keyboard navigation helpers
 * - Screen reader announcements via live regions
 * - Reduced motion detection
 * - High contrast mode support
 * - Color contrast validation
 */

// ── Screen Reader Announcements ──────────────────────────────────────────────

let liveRegion: HTMLElement | null = null;

/**
 * Announce a message to screen readers via an ARIA live region.
 * @param message The text to announce
 * @param priority "polite" (default) or "assertive" for urgent messages
 */
export function announce(message: string, priority: "polite" | "assertive" = "polite"): void {
  if (!liveRegion) {
    liveRegion = document.createElement("div");
    liveRegion.setAttribute("role", "status");
    liveRegion.setAttribute("aria-live", priority);
    liveRegion.setAttribute("aria-atomic", "true");
    liveRegion.className = "sr-only";
    liveRegion.style.cssText =
      "position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0";
    document.body.appendChild(liveRegion);
  }

  // Update priority if needed
  liveRegion.setAttribute("aria-live", priority);

  // Clear and re-set to trigger announcement
  liveRegion.textContent = "";
  requestAnimationFrame(() => {
    if (liveRegion) liveRegion.textContent = message;
  });
}

/**
 * Announce a page navigation to screen readers.
 */
export function announcePageChange(pageTitle: string): void {
  announce(`Navigated to ${pageTitle}`, "polite");
}

/**
 * Announce an error to screen readers.
 */
export function announceError(errorMessage: string): void {
  announce(`Error: ${errorMessage}`, "assertive");
}

// ── Focus Management ─────────────────────────────────────────────────────────

/**
 * Get all focusable elements within a container.
 */
export function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
    '[contenteditable]',
  ].join(", ");

  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => !el.hasAttribute("disabled") && el.offsetParent !== null
  );
}

/**
 * Create a focus trap within a container (for modals, dialogs, dropdowns).
 * Returns a cleanup function to remove the trap.
 */
export function createFocusTrap(container: HTMLElement): () => void {
  const previouslyFocused = document.activeElement as HTMLElement | null;

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key !== "Tab") return;

    const focusable = getFocusableElements(container);
    if (focusable.length === 0) return;

    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (event.shiftKey) {
      if (document.activeElement === first) {
        event.preventDefault();
        last.focus();
      }
    } else {
      if (document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  container.addEventListener("keydown", handleKeyDown);

  // Focus the first focusable element
  const focusable = getFocusableElements(container);
  if (focusable.length > 0) {
    focusable[0].focus();
  }

  // Return cleanup function
  return () => {
    container.removeEventListener("keydown", handleKeyDown);
    if (previouslyFocused && previouslyFocused.focus) {
      previouslyFocused.focus();
    }
  };
}

// ── Keyboard Navigation ──────────────────────────────────────────────────────

/**
 * Handle arrow key navigation within a list of items (e.g., menu, listbox).
 * Supports Up/Down for vertical lists and Left/Right for horizontal lists.
 */
export function handleArrowNavigation(
  event: KeyboardEvent,
  items: HTMLElement[],
  options?: {
    orientation?: "vertical" | "horizontal" | "both";
    wrap?: boolean;
    onSelect?: (item: HTMLElement, index: number) => void;
  }
): void {
  const { orientation = "vertical", wrap = true, onSelect } = options || {};

  const currentIndex = items.indexOf(document.activeElement as HTMLElement);
  if (currentIndex === -1) return;

  let nextIndex = currentIndex;

  const isVerticalKey = event.key === "ArrowDown" || event.key === "ArrowUp";
  const isHorizontalKey = event.key === "ArrowRight" || event.key === "ArrowLeft";

  if (
    (orientation === "vertical" && !isVerticalKey) ||
    (orientation === "horizontal" && !isHorizontalKey) ||
    (orientation === "both" && !isVerticalKey && !isHorizontalKey)
  ) {
    // Handle Enter/Space for selection
    if ((event.key === "Enter" || event.key === " ") && onSelect) {
      event.preventDefault();
      onSelect(items[currentIndex], currentIndex);
    }
    return;
  }

  event.preventDefault();

  if (event.key === "ArrowDown" || event.key === "ArrowRight") {
    nextIndex = currentIndex + 1;
    if (nextIndex >= items.length) {
      nextIndex = wrap ? 0 : items.length - 1;
    }
  } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
    nextIndex = currentIndex - 1;
    if (nextIndex < 0) {
      nextIndex = wrap ? items.length - 1 : 0;
    }
  }

  if (event.key === "Home") {
    nextIndex = 0;
  } else if (event.key === "End") {
    nextIndex = items.length - 1;
  }

  items[nextIndex].focus();
}

// ── Media Query Helpers ──────────────────────────────────────────────────────

/**
 * Check if the user prefers reduced motion.
 */
export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Check if the user prefers high contrast.
 */
export function prefersHighContrast(): boolean {
  return (
    window.matchMedia("(prefers-contrast: more)").matches ||
    window.matchMedia("(-ms-high-contrast: active)").matches
  );
}

/**
 * Check if the user prefers a dark color scheme.
 */
export function prefersDarkMode(): boolean {
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

// ── Color Contrast ───────────────────────────────────────────────────────────

/**
 * Calculate the relative luminance of a color.
 * @param r Red (0-255)
 * @param g Green (0-255)
 * @param b Blue (0-255)
 */
function relativeLuminance(r: number, g: number, b: number): number {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

/**
 * Calculate the contrast ratio between two colors.
 * Returns a value between 1 and 21.
 * WCAG AA requires 4.5:1 for normal text, 3:1 for large text.
 */
export function contrastRatio(
  fg: [number, number, number],
  bg: [number, number, number]
): number {
  const l1 = relativeLuminance(...fg);
  const l2 = relativeLuminance(...bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Check if a color combination meets WCAG AA contrast requirements.
 */
export function meetsWCAG_AA(
  fg: [number, number, number],
  bg: [number, number, number],
  isLargeText: boolean = false
): boolean {
  const ratio = contrastRatio(fg, bg);
  return isLargeText ? ratio >= 3 : ratio >= 4.5;
}

// ── Roving Tabindex ──────────────────────────────────────────────────────────

/**
 * Manage roving tabindex for a group of related items.
 * Only one item in the group has tabindex="0" at a time.
 */
export function setRovingTabindex(items: HTMLElement[], activeIndex: number): void {
  items.forEach((item, index) => {
    item.setAttribute("tabindex", index === activeIndex ? "0" : "-1");
  });
}
