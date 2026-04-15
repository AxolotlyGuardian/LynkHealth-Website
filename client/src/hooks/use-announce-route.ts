/**
 * useAnnounceRoute — Announce route changes to screen readers
 *
 * WCAG 2.1 Success Criterion 4.1.3 (Status Messages)
 *
 * In SPAs, page navigation doesn't trigger a browser page load,
 * so screen readers don't announce the new page. This hook
 * watches for route changes and announces them via a live region.
 *
 * Usage (in App.tsx):
 *   useAnnounceRoute();
 */
import { useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { announce } from "@/lib/accessibility";

// Map routes to human-readable page names
const routeNames: Record<string, string> = {
  "/": "Home",
  "/about": "About",
  "/services/ccm": "Chronic Care Management",
  "/services/rpm": "Remote Patient Monitoring",
  "/services/rtm": "Remote Therapeutic Monitoring",
  "/services/apcm": "Advanced Primary Care Management",
  "/services/bhi": "Behavioral Health Integration",
  "/services/overnight-on-call": "Overnight On-Call",
  "/services/chronic-wound-management": "Chronic Wound Management",
  "/how-it-works": "How It Works",
  "/resources": "Resources",
  "/contact": "Contact",
  "/calculator": "Revenue Calculator",
  "/privacy": "Privacy Policy",
  "/terms": "Terms of Service",
  "/admin/login": "Admin Login",
  "/admin/dashboard": "Admin Dashboard",
};

export function useAnnounceRoute(): void {
  const [location] = useLocation();
  const prevLocation = useRef(location);

  useEffect(() => {
    if (location !== prevLocation.current) {
      const pageName = routeNames[location] || document.title || "Page";
      announce(`Navigated to ${pageName}`);

      // Also update the document title for browser tab
      if (routeNames[location]) {
        document.title = `${routeNames[location]} | LynkHealth`;
      }

      // Move focus to the main content area for keyboard users
      const main = document.getElementById("main-content");
      if (main) {
        main.focus({ preventScroll: true });
      }

      prevLocation.current = location;
    }
  }, [location]);
}
