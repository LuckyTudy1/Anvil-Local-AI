import type { CaseStudy } from "@/content/work";
import { cn } from "@/lib/utils";

/**
 * Case-study plates.
 *
 * There is no stock photography anywhere on this site, and no screenshots
 * either — a shrunken screenshot of a website tells you nothing except that a
 * website exists. Instead each study gets a plate: an abstract composition
 * generated deterministically from its slug, drawn in that project's palette,
 * in the language of an architect's elevation.
 *
 * The same slug always produces the same plate, so the identity is stable
 * across renders without storing an image anywhere.
 */

/** FNV-1a — small, fast, and stable across platforms. */
function hash(value: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Deterministic sequence seeded from the hash — mulberry32. */
function seeded(seed: number) {
  let state = seed;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function Plate({
  study,
  className,
  detailed = false,
}: {
  study: CaseStudy;
  className?: string;
  detailed?: boolean;
}) {
  const random = seeded(hash(study.slug));
  const { ink, paper, accent } = study.plate;

  // A ruled sheet: vertical division lines at irregular but stable intervals.
  const divisions = Array.from({ length: 7 }, () => 8 + random() * 84).sort((a, b) => a - b);

  // Stacked horizontal bands — the "elevation". Heights vary, one is accented.
  const bandCount = detailed ? 9 : 6;
  const accentBand = Math.floor(random() * bandCount);
  let cursor = 12;
  const bands = Array.from({ length: bandCount }, (_, index) => {
    const height = 3 + random() * 9;
    const x = 6 + random() * 22;
    const width = 30 + random() * 58;
    const band = { y: cursor, height, x, width, accent: index === accentBand };
    cursor += height + 2 + random() * 5;
    return band;
  }).filter((band) => band.y + band.height < 96);

  // One circle — the single curve in an otherwise orthogonal drawing.
  const circle = { cx: 20 + random() * 60, cy: 20 + random() * 60, r: 6 + random() * 14 };

  return (
    <div
      className={cn("relative overflow-hidden", className)}
      style={{ backgroundColor: paper }}
      role="img"
      aria-label={`Plate for ${study.client}`}
    >
      <svg viewBox="0 0 100 100" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
        {/* Setting-out lines */}
        {divisions.map((x, index) => (
          <line
            key={index}
            x1={x}
            x2={x}
            y1="0"
            y2="100"
            stroke={ink}
            strokeWidth="0.15"
            opacity="0.18"
          />
        ))}

        {/* Baseline */}
        <line x1="0" x2="100" y1="88" y2="88" stroke={ink} strokeWidth="0.4" opacity="0.5" />

        <circle
          cx={circle.cx}
          cy={circle.cy}
          r={circle.r}
          fill="none"
          stroke={ink}
          strokeWidth="0.3"
          opacity="0.3"
        />

        {bands.map((band, index) => (
          <rect
            key={index}
            x={band.x}
            y={band.y}
            width={band.width}
            height={band.height}
            fill={band.accent ? accent : ink}
            opacity={band.accent ? 0.92 : 0.14 + random() * 0.2}
          />
        ))}

        {/* The mark's lintel, quoting the identity into every plate. */}
        <rect x="6" y="92" width="42" height="1.4" fill={ink} opacity="0.7" />
      </svg>

      <span
        className="absolute bottom-3 right-4 font-mono text-[0.5625rem] uppercase tracking-[0.16em]"
        style={{ color: ink, opacity: 0.45 }}
      >
        {study.slug.replace(/-/g, " ")} · {study.year}
      </span>
    </div>
  );
}
