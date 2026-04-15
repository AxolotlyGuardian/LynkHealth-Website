/**
 * useKeyboardNavigation — Hook for keyboard navigation in complex widgets
 *
 * WCAG 2.1 Success Criterion 2.1.1 (Keyboard)
 *
 * Provides arrow key navigation, Home/End support, and type-ahead
 * search for lists, menus, and other composite widgets.
 *
 * Usage:
 *   const { activeIndex, handleKeyDown } = useKeyboardNavigation({
 *     itemCount: items.length,
 *     onSelect: (index) => selectItem(items[index]),
 *   });
 */
import { useState, useCallback, useRef } from "react";

interface UseKeyboardNavigationOptions {
  /** Total number of items in the list */
  itemCount: number;
  /** Callback when an item is selected (Enter/Space) */
  onSelect?: (index: number) => void;
  /** Callback when active index changes */
  onActiveChange?: (index: number) => void;
  /** Orientation of the list */
  orientation?: "vertical" | "horizontal" | "both";
  /** Whether navigation wraps around */
  wrap?: boolean;
  /** Initial active index */
  initialIndex?: number;
  /** Labels for type-ahead search */
  itemLabels?: string[];
}

interface UseKeyboardNavigationReturn {
  /** Currently active (focused) index */
  activeIndex: number;
  /** Set the active index programmatically */
  setActiveIndex: (index: number) => void;
  /** Keyboard event handler to attach to the container */
  handleKeyDown: (event: React.KeyboardEvent) => void;
}

export function useKeyboardNavigation(
  options: UseKeyboardNavigationOptions
): UseKeyboardNavigationReturn {
  const {
    itemCount,
    onSelect,
    onActiveChange,
    orientation = "vertical",
    wrap = true,
    initialIndex = 0,
    itemLabels,
  } = options;

  const [activeIndex, setActiveIndexState] = useState(initialIndex);
  const typeAheadRef = useRef("");
  const typeAheadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setActiveIndex = useCallback(
    (index: number) => {
      setActiveIndexState(index);
      onActiveChange?.(index);
    },
    [onActiveChange]
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (itemCount === 0) return;

      let nextIndex = activeIndex;
      let handled = false;

      // Arrow navigation
      const isNext =
        (orientation !== "horizontal" && event.key === "ArrowDown") ||
        (orientation !== "vertical" && event.key === "ArrowRight");

      const isPrev =
        (orientation !== "horizontal" && event.key === "ArrowUp") ||
        (orientation !== "vertical" && event.key === "ArrowLeft");

      if (isNext) {
        nextIndex = activeIndex + 1;
        if (nextIndex >= itemCount) nextIndex = wrap ? 0 : itemCount - 1;
        handled = true;
      } else if (isPrev) {
        nextIndex = activeIndex - 1;
        if (nextIndex < 0) nextIndex = wrap ? itemCount - 1 : 0;
        handled = true;
      } else if (event.key === "Home") {
        nextIndex = 0;
        handled = true;
      } else if (event.key === "End") {
        nextIndex = itemCount - 1;
        handled = true;
      } else if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        onSelect?.(activeIndex);
        return;
      } else if (event.key === "Escape") {
        // Let parent handle Escape
        return;
      } else if (event.key.length === 1 && itemLabels) {
        // Type-ahead search
        if (typeAheadTimerRef.current) clearTimeout(typeAheadTimerRef.current);
        typeAheadRef.current += event.key.toLowerCase();

        const match = itemLabels.findIndex((label) =>
          label.toLowerCase().startsWith(typeAheadRef.current)
        );
        if (match !== -1) {
          nextIndex = match;
          handled = true;
        }

        typeAheadTimerRef.current = setTimeout(() => {
          typeAheadRef.current = "";
        }, 500);
      }

      if (handled) {
        event.preventDefault();
        setActiveIndex(nextIndex);
      }
    },
    [activeIndex, itemCount, onSelect, orientation, wrap, setActiveIndex, itemLabels]
  );

  return {
    activeIndex,
    setActiveIndex,
    handleKeyDown,
  };
}
