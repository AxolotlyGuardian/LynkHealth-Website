/**
 * Keyboard Detection — Detect keyboard vs mouse navigation
 *
 * Adds a `keyboard-navigation` class to the body when the user
 * is navigating with a keyboard (Tab key), and removes it when
 * they click with a mouse. This allows CSS to show enhanced
 * focus indicators only for keyboard users.
 *
 * Call `initKeyboardDetection()` once in the app entry point.
 */

let initialized = false;

export function initKeyboardDetection(): void {
  if (initialized || typeof window === "undefined") return;
  initialized = true;

  // Detect Tab key press to enable keyboard navigation mode
  window.addEventListener("keydown", (event) => {
    if (event.key === "Tab") {
      document.body.classList.add("keyboard-navigation");
    }
  });

  // Detect mouse click to disable keyboard navigation mode
  window.addEventListener("mousedown", () => {
    document.body.classList.remove("keyboard-navigation");
  });
}
