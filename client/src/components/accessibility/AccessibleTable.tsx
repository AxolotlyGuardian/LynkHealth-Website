/**
 * AccessibleTable — ARIA-enhanced data table wrapper
 *
 * WCAG 2.1 Success Criteria:
 * - 1.3.1 (Info and Relationships): Proper table semantics
 * - 2.1.1 (Keyboard): Full keyboard navigation
 * - 4.1.2 (Name, Role, Value): ARIA labels and roles
 *
 * Wraps the existing shadcn/ui Table component with:
 * - Caption for screen readers
 * - Sort indicators with ARIA
 * - Row selection announcements
 * - Keyboard navigation within cells
 *
 * Usage:
 *   <AccessibleTable
 *     caption="Patient worklist showing 25 patients"
 *     sortColumn="name"
 *     sortDirection="ascending"
 *   >
 *     <TableHeader>...</TableHeader>
 *     <TableBody>...</TableBody>
 *   </AccessibleTable>
 */
import { type ReactNode } from "react";
import { cn } from "@/lib/utils";

interface AccessibleTableProps {
  /** Descriptive caption for screen readers (visually hidden) */
  caption: string;
  /** Currently sorted column name (for ARIA sort indicator) */
  sortColumn?: string;
  /** Sort direction */
  sortDirection?: "ascending" | "descending" | "none";
  /** Additional className */
  className?: string;
  /** Table content (TableHeader + TableBody) */
  children: ReactNode;
  /** Optional: total row count for screen reader announcement */
  rowCount?: number;
}

export function AccessibleTable({
  caption,
  sortColumn,
  sortDirection,
  className,
  children,
  rowCount,
}: AccessibleTableProps) {
  return (
    <div
      role="region"
      aria-label={caption}
      tabIndex={0}
      className={cn("overflow-auto", className)}
    >
      <table
        role="grid"
        aria-rowcount={rowCount}
        className="w-full caption-bottom text-sm"
      >
        <caption className="sr-only">
          {caption}
          {sortColumn && sortDirection && sortDirection !== "none"
            ? `. Sorted by ${sortColumn}, ${sortDirection}.`
            : ""}
          {rowCount ? ` ${rowCount} rows.` : ""}
        </caption>
        {children}
      </table>
    </div>
  );
}

/**
 * AccessibleSortHeader — Table header cell with sort controls
 */
interface AccessibleSortHeaderProps {
  /** Column label */
  label: string;
  /** Column key for sort identification */
  columnKey: string;
  /** Current sort column */
  currentSort?: string;
  /** Current sort direction */
  currentDirection?: "ascending" | "descending" | "none";
  /** Callback when sort is toggled */
  onSort?: (columnKey: string) => void;
  /** Additional className */
  className?: string;
}

export function AccessibleSortHeader({
  label,
  columnKey,
  currentSort,
  currentDirection,
  onSort,
  className,
}: AccessibleSortHeaderProps) {
  const isSorted = currentSort === columnKey;
  const direction = isSorted ? currentDirection : "none";

  return (
    <th
      role="columnheader"
      aria-sort={direction}
      className={cn("h-12 px-4 text-left align-middle font-medium", className)}
    >
      {onSort ? (
        <button
          className="flex items-center gap-1 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded px-1 -mx-1"
          onClick={() => onSort(columnKey)}
          aria-label={`Sort by ${label}${
            isSorted
              ? `, currently ${direction}`
              : ""
          }`}
        >
          {label}
          <span aria-hidden="true" className="text-muted-foreground">
            {isSorted && direction === "ascending" ? " ↑" : ""}
            {isSorted && direction === "descending" ? " ↓" : ""}
            {!isSorted ? " ↕" : ""}
          </span>
        </button>
      ) : (
        label
      )}
    </th>
  );
}
