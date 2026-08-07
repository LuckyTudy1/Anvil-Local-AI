import { cn } from "@/lib/utils";

/**
 * Charts.
 *
 * Hand-drawn SVG rather than a charting library. Recharts and its cousins bring
 * 120KB and a house style that reads as "dashboard template" — the exact thing
 * this project exists to avoid. These are small, typed, server-rendered, and
 * inherit the design tokens, so a chart looks like the rest of the page.
 */

export type Point = { label: string; value: number };

function niceCeiling(max: number) {
  if (max <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(max));
  return Math.ceil(max / magnitude) * magnitude;
}

/** Catmull-Rom to cubic Bézier — a smooth line through every point. */
function smoothPath(points: Array<{ x: number; y: number }>) {
  if (points.length < 2) return "";
  const d = [`M ${points[0]!.x} ${points[0]!.y}`];
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i - 1] ?? points[i]!;
    const p1 = points[i]!;
    const p2 = points[i + 1]!;
    const p3 = points[i + 2] ?? p2;
    const c1x = p1.x + (p2.x - p0.x) / 6;
    const c1y = p1.y + (p2.y - p0.y) / 6;
    const c2x = p2.x - (p3.x - p1.x) / 6;
    const c2y = p2.y - (p3.y - p1.y) / 6;
    d.push(`C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`);
  }
  return d.join(" ");
}

export function LineChart({
  data,
  height = 200,
  format = (value: number) => String(value),
  className,
  showArea = true,
}: {
  data: Point[];
  height?: number;
  format?: (value: number) => string;
  className?: string;
  showArea?: boolean;
}) {
  if (data.length < 2) {
    return (
      <div
        className={cn("grid place-items-center border border-dashed border-line text-[0.8125rem] text-faint", className)}
        style={{ height }}
      >
        Not enough data yet
      </div>
    );
  }

  const width = 640;
  const padding = { top: 16, right: 8, bottom: 26, left: 8 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const max = niceCeiling(Math.max(...data.map((d) => d.value)));

  const points = data.map((point, index) => ({
    x: padding.left + (index / (data.length - 1)) * plotWidth,
    y: padding.top + plotHeight - (point.value / max) * plotHeight,
    ...point,
  }));

  const line = smoothPath(points);
  const area = `${line} L ${points.at(-1)!.x} ${padding.top + plotHeight} L ${points[0]!.x} ${padding.top + plotHeight} Z`;

  return (
    <figure className={cn("w-full", className)}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full overflow-visible"
        role="img"
        aria-label={`Trend from ${data[0]!.label} to ${data.at(-1)!.label}, peaking at ${format(Math.max(...data.map((d) => d.value)))}`}
        preserveAspectRatio="none"
      >
        {[0, 0.5, 1].map((fraction) => (
          <line
            key={fraction}
            x1={padding.left}
            x2={width - padding.right}
            y1={padding.top + plotHeight * fraction}
            y2={padding.top + plotHeight * fraction}
            className="stroke-line"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
        ))}

        {showArea ? <path d={area} className="fill-oxide/8" /> : null}
        <path
          d={line}
          fill="none"
          className="stroke-oxide"
          strokeWidth="1.75"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />

        {points.map((point) => (
          <circle
            key={point.label}
            cx={point.x}
            cy={point.y}
            r="2.5"
            className="fill-paper stroke-oxide"
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>

      <figcaption className="flex justify-between pt-3">
        {data.map((point, index) =>
          index === 0 || index === data.length - 1 || index === Math.floor(data.length / 2) ? (
            <span key={point.label} className="label">
              {point.label}
            </span>
          ) : null,
        )}
      </figcaption>
    </figure>
  );
}

export function BarChart({
  data,
  height = 200,
  format = (value: number) => String(value),
  className,
  highlightLast = true,
}: {
  data: Point[];
  height?: number;
  format?: (value: number) => string;
  className?: string;
  highlightLast?: boolean;
}) {
  if (!data.length) {
    return (
      <div
        className={cn("grid place-items-center border border-dashed border-line text-[0.8125rem] text-faint", className)}
        style={{ height }}
      >
        No data yet
      </div>
    );
  }

  const max = niceCeiling(Math.max(...data.map((d) => d.value), 1));

  return (
    <figure className={cn("w-full", className)}>
      {/* Columns must stretch to the full plot height for their percentage
          heights to resolve against anything — `items-end` here would collapse
          every bar to zero. The bar is pushed down by `justify-end` instead. */}
      <div className="flex items-stretch gap-[3px]" style={{ height }} role="img" aria-label="Bar chart">
        {data.map((point, index) => {
          const isLast = index === data.length - 1;
          return (
            <div key={point.label} className="group/bar relative flex flex-1 flex-col justify-end">
              <div
                className={cn(
                  "w-full transition-[height,background-color] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]",
                  highlightLast && isLast ? "bg-oxide" : "bg-ink/15 group-hover/bar:bg-ink/35",
                )}
                style={{ height: `${Math.max((point.value / max) * 100, point.value > 0 ? 2 : 0)}%` }}
              />
              {/* Value on hover — no tooltip library, just a positioned span. */}
              <span className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap bg-ink px-1.5 py-0.5 font-mono text-[0.625rem] text-paper opacity-0 transition-opacity duration-200 group-hover/bar:opacity-100">
                {format(point.value)}
              </span>
            </div>
          );
        })}
      </div>
      <figcaption className="flex justify-between pt-3">
        <span className="label">{data[0]!.label}</span>
        <span className="label">{data.at(-1)!.label}</span>
      </figcaption>
    </figure>
  );
}

/**
 * Proportional ring. Used for hosting renewal progress and conversion rate —
 * one number, one arc, no legend.
 */
export function Ring({
  value,
  max = 100,
  label,
  caption,
  size = 132,
  tone = "oxide",
}: {
  /** Null means the rate is undefined — nothing has happened yet. */
  value: number | null;
  max?: number;
  label: string;
  caption?: string;
  size?: number;
  tone?: "oxide" | "moss" | "positive" | "caution";
}) {
  // A rate with no denominator is not zero and it is certainly not 100%.
  // Draw an empty track and say so, rather than inventing a figure.
  if (value === null || Number.isNaN(value)) {
    return (
      <figure className="flex flex-col items-center gap-3">
        <div className="relative" style={{ width: size, height: size }}>
          <svg viewBox="0 0 128 128" className="h-full w-full" role="img" aria-label={`${label}: no data yet`}>
            <circle cx="64" cy="64" r="54" fill="none" className="stroke-line" strokeWidth="6" strokeDasharray="3 6" />
          </svg>
          <div className="absolute inset-0 grid place-content-center text-center">
            <span className="font-display text-[1.6rem] leading-none tracking-[-0.03em] text-faint">—</span>
          </div>
        </div>
        <figcaption className="text-center">
          <p className="label">{label}</p>
          <p className="pt-1 text-[0.75rem] text-faint">No data yet</p>
        </figcaption>
      </figure>
    );
  }

  const percent = Math.max(0, Math.min(1, value / max));
  const radius = 54;
  const circumference = 2 * Math.PI * radius;

  const stroke =
    tone === "moss" ? "stroke-moss" : tone === "positive" ? "stroke-positive" : tone === "caution" ? "stroke-caution" : "stroke-oxide";

  return (
    <figure className="flex flex-col items-center gap-3">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90" role="img" aria-label={`${label}: ${Math.round(percent * 100)}%`}>
          <circle cx="64" cy="64" r={radius} fill="none" className="stroke-line" strokeWidth="6" />
          <circle
            cx="64"
            cy="64"
            r={radius}
            fill="none"
            className={stroke}
            strokeWidth="6"
            strokeLinecap="butt"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - percent)}
            style={{ transition: "stroke-dashoffset 900ms cubic-bezier(0.16,1,0.3,1)" }}
          />
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center">
          <span className="font-display text-[1.6rem] leading-none tracking-[-0.03em]">
            {Math.round(percent * 100)}%
          </span>
        </div>
      </div>
      <figcaption className="text-center">
        <p className="label">{label}</p>
        {caption ? <p className="pt-1 text-[0.75rem] text-faint">{caption}</p> : null}
      </figcaption>
    </figure>
  );
}

/** Inline trend for table rows. No axes, no labels — a shape, nothing more. */
export function Sparkline({
  values,
  className,
  tone = "oxide",
}: {
  values: number[];
  className?: string;
  tone?: "oxide" | "ink";
}) {
  if (values.length < 2) return <span className="text-faint">—</span>;

  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const points = values.map((value, index) => ({
    x: (index / (values.length - 1)) * 60,
    y: 16 - ((value - min) / span) * 14,
  }));

  return (
    <svg
      viewBox="0 0 60 18"
      className={cn("h-4 w-[60px]", className)}
      fill="none"
      aria-hidden
      preserveAspectRatio="none"
    >
      <path
        d={smoothPath(points)}
        className={tone === "oxide" ? "stroke-oxide" : "stroke-ink"}
        strokeWidth="1.25"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** Horizontal breakdown bar — revenue by source, pipeline by stage. */
export function StackedBar({
  segments,
  className,
}: {
  segments: Array<{ label: string; value: number; tone: "oxide" | "moss" | "brass" | "ink" }>;
  className?: string;
}) {
  const total = segments.reduce((acc, segment) => acc + segment.value, 0) || 1;
  const fills = { oxide: "bg-oxide", moss: "bg-moss", brass: "bg-brass", ink: "bg-ink/30" };

  return (
    <div className={className}>
      <div className="flex h-2 w-full gap-px overflow-hidden">
        {segments.map((segment) => (
          <div
            key={segment.label}
            className={cn("h-full transition-[width] duration-700", fills[segment.tone])}
            style={{ width: `${(segment.value / total) * 100}%` }}
            title={segment.label}
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-2 pt-4">
        {segments.map((segment) => (
          <li key={segment.label} className="flex items-center gap-2">
            <span className={cn("h-2 w-2", fills[segment.tone])} />
            <span className="text-[0.75rem] text-soft">{segment.label}</span>
            <span className="tnum text-[0.75rem] text-faint">
              {Math.round((segment.value / total) * 100)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
