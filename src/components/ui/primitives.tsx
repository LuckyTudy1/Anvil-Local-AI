import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * The rest of the system: status, structure, data and state. Everything here is
 * a server component — none of it needs interactivity, and shipping it as
 * client JavaScript would be an unforced cost.
 */

// ─── Status ──────────────────────────────────────────────────────────────────

export type Tone = "neutral" | "positive" | "caution" | "critical" | "oxide" | "moss" | "brass";

const toneStyles: Record<Tone, string> = {
  neutral: "border-line-strong text-soft",
  positive: "border-positive/35 bg-positive-wash text-positive",
  caution: "border-caution/35 bg-caution-wash text-caution",
  critical: "border-critical/35 bg-critical-wash text-critical",
  oxide: "border-oxide/35 bg-oxide-wash text-oxide",
  moss: "border-moss/35 bg-moss-wash text-moss",
  brass: "border-brass/35 bg-brass-wash text-brass",
};

export function Badge({
  tone = "neutral",
  children,
  className,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 border px-2 py-[3px] font-mono text-[0.625rem] uppercase tracking-[0.14em]",
        toneStyles[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** A live status light. Breathes only when the state is genuinely live. */
export function StatusDot({ tone = "neutral", live = false }: { tone?: Tone; live?: boolean }) {
  const colour =
    tone === "positive"
      ? "bg-positive"
      : tone === "caution"
        ? "bg-caution"
        : tone === "critical"
          ? "bg-critical"
          : tone === "oxide"
            ? "bg-oxide"
            : "bg-faint";

  return (
    <span className="relative inline-flex h-2 w-2 shrink-0">
      {live ? (
        <span className={cn("absolute inline-flex h-full w-full rounded-full opacity-60", colour)}
          style={{ animation: "breathe 3.2s ease-in-out infinite" }}
        />
      ) : null}
      <span className={cn("relative inline-flex h-2 w-2 rounded-full", colour)} />
    </span>
  );
}

// ─── Structure ───────────────────────────────────────────────────────────────

/**
 * Section heading with a hanging index in the margin. The index is what makes
 * the page read as a document rather than as a stack of cards.
 */
export function SectionHead({
  index,
  eyebrow,
  title,
  lede,
  align = "left",
  className,
}: {
  index?: string;
  eyebrow?: string;
  title: ReactNode;
  lede?: ReactNode;
  align?: "left" | "wide";
  className?: string;
}) {
  return (
    <div className={cn("relative", className)}>
      {/* The index sits inline with the eyebrow rather than hanging in the
          margin — the gutter narrows below 1600px and a hung marker would be
          clipped by the frame at exactly the widths most people browse at. */}
      {eyebrow || index ? (
        <p className="label flex items-center gap-2 pb-5">
          {index ? <span className="text-oxide">{index}</span> : null}
          {index && eyebrow ? <span aria-hidden>—</span> : null}
          {eyebrow}
        </p>
      ) : null}
      <h2 className={cn("text-title", align === "left" && "max-w-[18ch]")}>{title}</h2>
      {lede ? (
        <div className="max-w-[54ch] pt-6 text-lede text-soft pretty">{lede}</div>
      ) : null}
    </div>
  );
}

/** Panel — used sparingly. Most of the site is unboxed. */
export function Panel({
  children,
  className,
  tone = "raised",
}: {
  children: ReactNode;
  className?: string;
  tone?: "raised" | "sunken" | "inverse" | "bare";
}) {
  return (
    <div
      className={cn(
        "border",
        tone === "raised" && "border-line bg-raised",
        tone === "sunken" && "border-line bg-sunken",
        tone === "inverse" && "border-transparent bg-inverse text-ink-inverse",
        tone === "bare" && "border-line",
        className,
      )}
    >
      {children}
    </div>
  );
}

// ─── Data ────────────────────────────────────────────────────────────────────

export function DataTable({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("-mx-gutter overflow-x-auto px-gutter lg:mx-0 lg:px-0", className)}>
      <table className="w-full min-w-[42rem] border-collapse text-left">{children}</table>
    </div>
  );
}

export function Th({
  children,
  align = "left",
  className,
}: {
  children?: ReactNode;
  align?: "left" | "right";
  className?: string;
}) {
  return (
    <th
      scope="col"
      className={cn(
        "label border-b border-line-strong pb-3 pt-0 font-medium",
        align === "right" && "text-right",
        className,
      )}
    >
      {children}
    </th>
  );
}

export function Td({
  children,
  align = "left",
  className,
  mono,
}: {
  children?: ReactNode;
  align?: "left" | "right";
  className?: string;
  mono?: boolean;
}) {
  return (
    <td
      className={cn(
        "border-b border-line py-4 pr-6 align-middle text-[0.875rem] last:pr-0",
        align === "right" && "text-right",
        mono && "tnum",
        className,
      )}
    >
      {children}
    </td>
  );
}

/** Key figure for dashboards. The delta is only rendered when it is real. */
export function Stat({
  label,
  value,
  delta,
  note,
  tone = "neutral",
  className,
}: {
  label: string;
  value: ReactNode;
  delta?: { value: string; direction: "up" | "down" | "flat" };
  note?: string;
  tone?: Tone;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-2 border-t border-line-strong pt-4", className)}>
      <p className="label">{label}</p>
      <p
        className={cn(
          "font-display text-[clamp(1.75rem,1.2rem+1.6vw,2.6rem)] leading-none tracking-[-0.03em]",
          tone === "oxide" && "text-oxide",
          tone === "positive" && "text-positive",
          tone === "critical" && "text-critical",
        )}
      >
        {value}
      </p>
      {delta || note ? (
        <p className="flex items-center gap-2 text-[0.75rem] text-faint">
          {delta ? (
            <span
              className={cn(
                "tnum",
                delta.direction === "up" && "text-positive",
                delta.direction === "down" && "text-critical",
              )}
            >
              {delta.direction === "up" ? "↑" : delta.direction === "down" ? "↓" : "→"} {delta.value}
            </span>
          ) : null}
          {note ? <span>{note}</span> : null}
        </p>
      ) : null}
    </div>
  );
}

// ─── States ──────────────────────────────────────────────────────────────────

export function EmptyState({
  title,
  body,
  action,
  className,
}: {
  title: string;
  body: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("border border-dashed border-line-strong px-8 py-16 text-center", className)}>
      {/* The mark, reduced to a single beam — an empty plinth. */}
      <svg viewBox="0 0 64 20" className="mx-auto mb-6 h-4 w-16 text-faint/50" fill="currentColor" aria-hidden>
        <path d="M4 8h56v6H4z" />
      </svg>
      <p className="font-display text-heading">{title}</p>
      <p className="mx-auto max-w-[42ch] pt-3 text-[0.9375rem] leading-relaxed text-soft pretty">{body}</p>
      {action ? <div className="pt-7">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = "That didn't work",
  body,
  action,
}: {
  title?: string;
  body: string;
  action?: ReactNode;
}) {
  return (
    <div className="border border-critical/30 bg-critical-wash px-8 py-12 text-center">
      <p className="label pb-3 text-critical">Error</p>
      <p className="font-display text-heading text-ink">{title}</p>
      <p className="mx-auto max-w-[46ch] pt-3 text-[0.9375rem] leading-relaxed text-soft pretty">{body}</p>
      {action ? <div className="pt-7">{action}</div> : null}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("shimmer h-4 w-full bg-sunken", className)} aria-hidden />;
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-px" aria-busy role="status" aria-label="Loading">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center gap-6 border-b border-line py-5">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-3 flex-1" />
          <Skeleton className="h-3 w-20" />
        </div>
      ))}
    </div>
  );
}

/** Determinate progress. Used for project stage and hosting year elapsed. */
export function Progress({
  value,
  max = 100,
  label,
  tone = "oxide",
}: {
  value: number;
  max?: number;
  label?: string;
  tone?: Tone;
}) {
  const percent = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div className="w-full">
      {label ? (
        <div className="flex items-baseline justify-between pb-2">
          <span className="label">{label}</span>
          <span className="tnum text-[0.75rem] text-soft">{Math.round(percent)}%</span>
        </div>
      ) : null}
      <div
        role="progressbar"
        aria-valuenow={Math.round(percent)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
        className="h-[3px] w-full bg-sunken"
      >
        <div
          className={cn(
            "h-full transition-[width] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]",
            tone === "oxide" && "bg-oxide",
            tone === "positive" && "bg-positive",
            tone === "caution" && "bg-caution",
            tone === "critical" && "bg-critical",
            tone === "neutral" && "bg-ink",
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}

/** Definition list used on every detail view. */
export function DetailList({
  items,
  className,
}: {
  items: Array<{ label: string; value: ReactNode }>;
  className?: string;
}) {
  return (
    <dl className={cn("divide-y divide-line border-t border-line", className)}>
      {items.map((item) => (
        <div key={item.label} className="grid grid-cols-[minmax(7rem,10rem)_1fr] gap-4 py-3.5">
          <dt className="label pt-[3px]">{item.label}</dt>
          <dd className="min-w-0 text-[0.875rem] leading-relaxed text-ink">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
