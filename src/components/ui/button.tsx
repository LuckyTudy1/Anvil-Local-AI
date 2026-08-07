import Link from "next/link";
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * Buttons.
 *
 * Square corners, no shadow, no gradient. The primary button is a solid block
 * of ink with a wipe that fills from the bottom on hover — the one flourish in
 * the system, and it comes from letterpress rather than from Material.
 */

export type ButtonVariant = "primary" | "secondary" | "ghost" | "oxide" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const base =
  "group/btn relative inline-flex select-none items-center justify-center gap-2.5 overflow-hidden " +
  "font-medium tracking-[-0.01em] whitespace-nowrap transition-colors duration-300 " +
  "disabled:pointer-events-none disabled:opacity-40 " +
  "focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-oxide";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-ink text-paper hover:text-paper",
  oxide: "bg-oxide text-white hover:bg-oxide-hover",
  secondary: "border border-line-strong text-ink hover:border-ink",
  ghost: "text-ink hover:bg-sunken",
  danger: "border border-critical/40 text-critical hover:bg-critical-wash",
};

const sizes: Record<ButtonSize, string> = {
  sm: "h-9 px-4 text-[0.8125rem]",
  md: "h-12 px-6 text-[0.9375rem]",
  lg: "h-14 px-8 text-base",
};

/** The fill that rises on hover. Only the solid variants get it. */
function Wipe({ variant }: { variant: ButtonVariant }) {
  if (variant !== "primary" && variant !== "secondary") return null;
  return (
    <span
      aria-hidden
      className={cn(
        "absolute inset-0 -z-0 origin-bottom scale-y-0 transition-transform duration-[450ms]",
        "ease-[cubic-bezier(0.16,1,0.3,1)] group-hover/btn:scale-y-100",
        variant === "primary" ? "bg-oxide" : "bg-ink",
      )}
    />
  );
}

type CommonProps = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  children: ReactNode;
};

export const Button = forwardRef<
  HTMLButtonElement,
  CommonProps & ButtonHTMLAttributes<HTMLButtonElement>
>(function Button({ variant = "primary", size = "md", className, children, ...props }, ref) {
  return (
    <button ref={ref} className={cn(base, variants[variant], sizes[size], className)} {...props}>
      <Wipe variant={variant} />
      <span
        className={cn(
          "relative z-10 inline-flex items-center gap-2.5",
          variant === "secondary" && "transition-colors duration-300 group-hover/btn:text-paper",
        )}
      >
        {children}
      </span>
    </button>
  );
});

export function ButtonLink({
  href,
  variant = "primary",
  size = "md",
  className,
  children,
  prefetch,
  target,
  rel,
}: CommonProps & {
  href: string;
  prefetch?: boolean;
  target?: string;
  rel?: string;
}) {
  const external = href.startsWith("http") || href.startsWith("mailto:");
  const classes = cn(base, variants[variant], sizes[size], className);
  const inner = (
    <>
      <Wipe variant={variant} />
      <span
        className={cn(
          "relative z-10 inline-flex items-center gap-2.5",
          variant === "secondary" && "transition-colors duration-300 group-hover/btn:text-paper",
        )}
      >
        {children}
      </span>
    </>
  );

  if (external) {
    return (
      <a href={href} className={classes} target={target ?? "_blank"} rel={rel ?? "noreferrer noopener"}>
        {inner}
      </a>
    );
  }

  return (
    <Link href={href} className={classes} prefetch={prefetch}>
      {inner}
    </Link>
  );
}

/** The arrow used across CTAs. Nudges right on hover, never bounces. */
export function Arrow({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 12"
      className={cn(
        "h-2.5 w-4 transition-transform duration-[450ms] ease-[cubic-bezier(0.16,1,0.3,1)] group-hover/btn:translate-x-1",
        className,
      )}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      aria-hidden
    >
      <path d="M0 6h18M13 1l5 5-5 5" />
    </svg>
  );
}
