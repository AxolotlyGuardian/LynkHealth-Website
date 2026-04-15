/**
 * AccessibleFormField — Accessible form field wrapper
 *
 * WCAG 2.1 Success Criteria:
 * - 1.3.1 (Info and Relationships): Label-input association
 * - 3.3.1 (Error Identification): Error messages linked to fields
 * - 3.3.2 (Labels or Instructions): Visible labels and hints
 * - 4.1.2 (Name, Role, Value): Proper ARIA attributes
 *
 * Wraps form inputs with proper label association, error messaging,
 * help text, and required field indicators.
 *
 * Usage:
 *   <AccessibleFormField
 *     label="Patient Name"
 *     error={errors.name}
 *     required
 *     helpText="Enter the patient's full legal name"
 *   >
 *     <Input id="patient-name" {...register("name")} />
 *   </AccessibleFormField>
 */
import { type ReactNode, useId } from "react";
import { cn } from "@/lib/utils";

interface AccessibleFormFieldProps {
  /** Field label text */
  label: string;
  /** Error message (if any) */
  error?: string;
  /** Help text / instructions */
  helpText?: string;
  /** Whether the field is required */
  required?: boolean;
  /** Additional className for the wrapper */
  className?: string;
  /** The form input element */
  children: ReactNode;
  /** Override the auto-generated ID */
  htmlFor?: string;
}

export function AccessibleFormField({
  label,
  error,
  helpText,
  required = false,
  className,
  children,
  htmlFor,
}: AccessibleFormFieldProps) {
  const autoId = useId();
  const fieldId = htmlFor || autoId;
  const errorId = `${fieldId}-error`;
  const helpId = `${fieldId}-help`;

  return (
    <div className={cn("space-y-1.5", className)}>
      <label
        htmlFor={fieldId}
        className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
        data-required={required || undefined}
      >
        {label}
        {required && (
          <span className="text-destructive ml-1" aria-hidden="true">
            *
          </span>
        )}
        {required && <span className="sr-only"> (required)</span>}
      </label>

      {children}

      {helpText && !error && (
        <p id={helpId} className="text-xs text-muted-foreground">
          {helpText}
        </p>
      )}

      {error && (
        <p
          id={errorId}
          role="alert"
          className="text-xs text-destructive font-medium"
        >
          {error}
        </p>
      )}
    </div>
  );
}
