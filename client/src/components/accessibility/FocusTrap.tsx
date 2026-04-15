/**
 * FocusTrap — Trap keyboard focus within a container
 *
 * WCAG 2.1 Success Criterion 2.1.2 (No Keyboard Trap) &
 * WCAG 2.4.3 (Focus Order)
 *
 * Wraps content (modals, dialogs, drawers) to ensure Tab/Shift+Tab
 * cycles only through focusable elements within the container.
 * Focus returns to the previously focused element on unmount.
 *
 * Usage:
 *   <FocusTrap active={isOpen}>
 *     <dialog>...</dialog>
 *   </FocusTrap>
 */
import { useEffect, useRef, type ReactNode } from "react";
import { createFocusTrap } from "@/lib/accessibility";

interface FocusTrapProps {
  /** Whether the focus trap is active */
  active: boolean;
  /** Content to trap focus within */
  children: ReactNode;
  /** Optional: restore focus to a specific element on deactivation */
  restoreFocusTo?: HTMLElement | null;
}

export function FocusTrap({ active, children, restoreFocusTo }: FocusTrapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (active && containerRef.current) {
      cleanupRef.current = createFocusTrap(containerRef.current);
    }

    return () => {
      if (cleanupRef.current) {
        cleanupRef.current();
        cleanupRef.current = null;
      }
      if (restoreFocusTo) {
        restoreFocusTo.focus();
      }
    };
  }, [active, restoreFocusTo]);

  return (
    <div ref={containerRef} role="presentation">
      {children}
    </div>
  );
}
