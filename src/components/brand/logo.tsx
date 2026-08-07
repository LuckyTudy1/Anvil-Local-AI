import { LOCKUP, MARK, WORDMARK } from "@/lib/brand";
import { cn } from "@/lib/utils";

type MarkProps = {
  className?: string;
  title?: string;
};

/** The bare post-and-beam mark. Inherits `currentColor`. */
export function HaldenMark({ className, title }: MarkProps) {
  return (
    <svg
      viewBox={MARK.viewBox}
      className={cn("h-6 w-6", className)}
      fill="currentColor"
      role={title ? "img" : "presentation"}
      aria-hidden={title ? undefined : true}
    >
      {title ? <title>{title}</title> : null}
      {MARK.paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

/** The constructed logotype on its own, without the mark. */
export function HaldenWordmark({ className, title }: MarkProps) {
  return (
    <svg
      viewBox={`0 0 ${WORDMARK.width} ${WORDMARK.height}`}
      className={cn("h-4 w-auto", className)}
      fill="currentColor"
      role={title ? "img" : "presentation"}
      aria-hidden={title ? undefined : true}
    >
      {title ? <title>{title}</title> : null}
      {WORDMARK.letters.map((letter) => (
        <path
          key={letter.char + letter.x}
          transform={`translate(${letter.x} 0)`}
          d={letter.d}
          fillRule={"fillRule" in letter ? letter.fillRule : undefined}
        />
      ))}
    </svg>
  );
}

/**
 * The primary horizontal lockup. Everything is `currentColor`, so the light,
 * dark and monochrome variants are the same file — the surface decides.
 */
export function HaldenLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox={LOCKUP.viewBox}
      className={cn("h-7 w-auto", className)}
      fill="currentColor"
      role="img"
    >
      <title>Halden</title>
      <g transform={`scale(${LOCKUP.markScale})`}>
        {MARK.paths.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <g transform={`translate(${LOCKUP.wordmarkX} ${LOCKUP.wordmarkY})`}>
        {WORDMARK.letters.map((letter) => (
          <path
            key={letter.char + letter.x}
            transform={`translate(${letter.x} 0)`}
            d={letter.d}
            fillRule={"fillRule" in letter ? letter.fillRule : undefined}
          />
        ))}
      </g>
    </svg>
  );
}

/** Square app icon: mark reversed out of a solid ink field. */
export function HaldenIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("h-9 w-9", className)} role="img">
      <title>Halden</title>
      <rect width="64" height="64" rx="14" fill="currentColor" />
      <g fill="var(--paper, #F3EFE6)" transform="translate(32 32) scale(0.66) translate(-32 -32)">
        {MARK.paths.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  );
}
