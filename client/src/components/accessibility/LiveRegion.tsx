/**
 * LiveRegion — ARIA live region for dynamic content announcements
 *
 * WCAG 2.1 Success Criterion 4.1.3 (Status Messages)
 *
 * Provides a declarative React component for announcing dynamic
 * content changes to screen readers. Useful for:
 * - Form validation errors
 * - Loading states
 * - Search result counts
 * - Success/error messages
 * - Real-time data updates
 *
 * Usage:
 *   <LiveRegion message={`${count} results found`} />
 *   <LiveRegion message={errorMsg} priority="assertive" />
 */
import { useEffect, useRef } from "react";

interface LiveRegionProps {
  /** The message to announce. Changes trigger new announcements. */
  message: string;
  /** Priority: "polite" waits for silence, "assertive" interrupts */
  priority?: "polite" | "assertive";
  /** Role: "status" for updates, "alert" for errors/warnings */
  role?: "status" | "alert" | "log";
  /** Whether to announce the full message or just changes */
  atomic?: boolean;
  /** Optional className for the visually hidden container */
  className?: string;
}

export function LiveRegion({
  message,
  priority = "polite",
  role = "status",
  atomic = true,
  className,
}: LiveRegionProps) {
  const regionRef = useRef<HTMLDivElement>(null);
  const prevMessageRef = useRef("");

  useEffect(() => {
    // Only announce if the message actually changed
    if (message !== prevMessageRef.current && regionRef.current) {
      // Clear and re-set to force screen reader re-announcement
      regionRef.current.textContent = "";
      requestAnimationFrame(() => {
        if (regionRef.current) {
          regionRef.current.textContent = message;
        }
      });
      prevMessageRef.current = message;
    }
  }, [message]);

  return (
    <div
      ref={regionRef}
      role={role}
      aria-live={priority}
      aria-atomic={atomic}
      className={className || "sr-only"}
      style={
        !className
          ? {
              position: "absolute",
              width: "1px",
              height: "1px",
              padding: 0,
              margin: "-1px",
              overflow: "hidden",
              clip: "rect(0, 0, 0, 0)",
              whiteSpace: "nowrap",
              border: 0,
            }
          : undefined
      }
    />
  );
}

/**
 * AlertRegion — Assertive live region for error messages
 *
 * Convenience wrapper for LiveRegion with assertive priority.
 */
export function AlertRegion({ message }: { message: string }) {
  return <LiveRegion message={message} priority="assertive" role="alert" />;
}
