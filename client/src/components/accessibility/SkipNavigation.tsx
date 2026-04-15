/**
 * SkipNavigation — Skip to main content link for keyboard users
 *
 * WCAG 2.1 Success Criterion 2.4.1 (Bypass Blocks)
 * Provides a mechanism to skip repetitive navigation and jump
 * directly to the main content area.
 *
 * The link is visually hidden until focused via keyboard (Tab).
 */
export function SkipNavigation() {
  return (
    <a
      href="#main-content"
      className="
        sr-only focus:not-sr-only
        fixed top-2 left-2 z-[9999]
        bg-primary text-primary-foreground
        px-4 py-2 rounded-md
        text-sm font-semibold
        focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2
        transition-all
      "
      onClick={(e) => {
        e.preventDefault();
        const main = document.getElementById("main-content");
        if (main) {
          main.focus();
          main.scrollIntoView({ behavior: "smooth" });
        }
      }}
    >
      Skip to main content
    </a>
  );
}
