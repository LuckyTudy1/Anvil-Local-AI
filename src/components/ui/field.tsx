"use client";

import { createContext, forwardRef, useContext, useId, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Form primitives.
 *
 * Inputs are underlined rather than boxed — a ruled line on paper. The label
 * sits above in mono caps, the rule thickens and turns oxide on focus, and
 * errors appear beneath without shifting the layout.
 */

type FieldContext = { id: string; describedBy?: string; invalid: boolean };
const FieldCtx = createContext<FieldContext | null>(null);

function useField() {
  const ctx = useContext(FieldCtx);
  if (!ctx) throw new Error("Field parts must be used inside <Field>");
  return ctx;
}

export function Field({
  label,
  hint,
  error,
  required,
  optional,
  className,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  optional?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <FieldCtx.Provider value={{ id, describedBy, invalid: Boolean(error) }}>
      <div className={cn("group/field", className)}>
        <label htmlFor={id} className="label flex items-baseline gap-2 pb-2.5">
          <span className={cn(error && "text-critical")}>{label}</span>
          {required ? <span className="text-oxide">*</span> : null}
          {optional ? <span className="normal-case tracking-normal text-faint">optional</span> : null}
        </label>
        {hint ? (
          <p id={hintId} className="pb-3 text-[0.8125rem] leading-relaxed text-soft">
            {hint}
          </p>
        ) : null}
        {children}
        <div
          className={cn(
            "grid transition-[grid-template-rows] duration-300",
            error ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
          )}
        >
          <p id={errorId} role="alert" className="overflow-hidden text-[0.8125rem] text-critical">
            <span className="block pt-2">{error}</span>
          </p>
        </div>
      </div>
    </FieldCtx.Provider>
  );
}

const controlBase =
  "peer w-full bg-transparent pb-3 pt-1 text-[1.0625rem] text-ink outline-none " +
  "border-0 border-b transition-colors duration-300 placeholder:text-faint/70 " +
  "focus:outline-none disabled:opacity-50";

const controlState = (invalid: boolean) =>
  invalid
    ? "border-critical focus:border-critical"
    : "border-line-strong hover:border-ink/50 focus:border-oxide";

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    const { id, describedBy, invalid } = useField();
    return (
      <input
        ref={ref}
        id={id}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        className={cn(controlBase, controlState(invalid), className)}
        {...props}
      />
    );
  },
);

export function Textarea({
  className,
  rows = 4,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const { id, describedBy, invalid } = useField();
  return (
    <textarea
      id={id}
      rows={rows}
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      className={cn(controlBase, controlState(invalid), "resize-none leading-relaxed", className)}
      {...props}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  const { id, describedBy, invalid } = useField();
  return (
    <div className="relative">
      <select
        id={id}
        aria-describedby={describedBy}
        aria-invalid={invalid || undefined}
        className={cn(controlBase, controlState(invalid), "cursor-pointer appearance-none pr-8", className)}
        {...props}
      >
        {children}
      </select>
      <svg
        viewBox="0 0 12 8"
        className="pointer-events-none absolute right-1 top-2.5 h-2 w-3 text-faint transition-colors peer-focus:text-oxide"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        aria-hidden
      >
        <path d="M1 1.5 6 6.5 11 1.5" />
      </svg>
    </div>
  );
}

/**
 * A selectable card. Used for budget bands, hosting options and contact
 * preference — anywhere a radio would be too small a target and a dropdown
 * would hide the choices.
 */
export function OptionCard({
  name,
  value,
  checked,
  onChange,
  title,
  description,
  type = "radio",
  className,
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: (value: string, checked: boolean) => void;
  title: string;
  description?: string;
  type?: "radio" | "checkbox";
  className?: string;
}) {
  return (
    <label
      className={cn(
        "group relative flex cursor-pointer items-start gap-3.5 border p-4 transition-all duration-300",
        checked
          ? "border-ink bg-ink text-paper"
          : "border-line-strong hover:border-ink/60 hover:bg-raised",
        className,
      )}
    >
      <input
        type={type}
        name={name}
        value={value}
        checked={checked}
        onChange={(event) => onChange(value, event.target.checked)}
        className="sr-only"
      />
      <span
        aria-hidden
        className={cn(
          "mt-[3px] grid h-4 w-4 shrink-0 place-items-center border transition-colors duration-300",
          type === "radio" && "rounded-full",
          checked ? "border-paper" : "border-line-strong group-hover:border-ink/60",
        )}
      >
        <span
          className={cn(
            "h-1.5 w-1.5 bg-paper transition-transform duration-300",
            type === "radio" && "rounded-full",
            checked ? "scale-100" : "scale-0",
          )}
        />
      </span>
      <span className="min-w-0">
        <span className="block text-[0.9375rem] font-medium leading-snug">{title}</span>
        {description ? (
          <span
            className={cn(
              "mt-1 block text-[0.8125rem] leading-relaxed",
              checked ? "text-paper/65" : "text-soft",
            )}
          >
            {description}
          </span>
        ) : null}
      </span>
    </label>
  );
}

/** Compact multi-select pill, for feature and page lists. */
export function TogglePill({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label
      className={cn(
        "cursor-pointer select-none border px-3.5 py-2 text-[0.8125rem] transition-all duration-250",
        checked
          ? "border-ink bg-ink text-paper"
          : "border-line-strong text-soft hover:border-ink/60 hover:text-ink",
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="sr-only"
      />
      {label}
    </label>
  );
}

export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative h-6 w-11 shrink-0 border transition-colors duration-300",
        checked ? "border-ink bg-ink" : "border-line-strong bg-transparent",
      )}
    >
      <span
        className={cn(
          "absolute top-[3px] h-4 w-4 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]",
          checked ? "translate-x-[25px] bg-paper" : "translate-x-[3px] bg-ink/40",
        )}
      />
    </button>
  );
}
