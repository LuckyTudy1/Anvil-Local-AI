"use client";

import Link from "next/link";
import { useState } from "react";

import { Plate } from "@/components/marketing/plate";
import { CASE_STUDIES } from "@/content/work";
import { cn } from "@/lib/utils";

/**
 * The work index.
 *
 * A numbered list, not a grid of cards. Hovering a row swaps the specimen panel
 * beside it — the plate, the headline and the two figures that matter. On
 * narrow screens the panel collapses into each row, so nothing depends on a
 * pointer existing.
 */
export function WorkIndex() {
  const [active, setActive] = useState(0);
  const study = CASE_STUDIES[active];

  // Nothing published yet. Callers render their own empty state; this guard
  // exists so the component can never crash on an empty portfolio.
  if (!study) return null;

  return (
    <div className="grid gap-12 lg:grid-cols-12 lg:gap-16">
      {/* Specimen — sticky, follows the reader down the list. */}
      <div className="hidden lg:col-span-5 lg:block">
        <div className="sticky top-28">
          <div className="relative aspect-[4/5] w-full overflow-hidden">
            {CASE_STUDIES.map((item, index) => (
              <div
                key={item.slug}
                className={cn(
                  "absolute inset-0 transition-[opacity,transform] duration-[800ms] ease-[cubic-bezier(0.16,1,0.3,1)]",
                  index === active ? "z-10 scale-100 opacity-100" : "z-0 scale-[1.03] opacity-0",
                )}
                aria-hidden={index !== active}
              >
                <Plate study={item} className="h-full w-full" />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-6 pt-8">
            {study.metrics.slice(0, 2).map((metric) => (
              <div key={metric.label} className="border-t border-line-strong pt-4">
                <p className="label pb-2">{metric.label}</p>
                <p className="font-display text-[1.75rem] leading-none tracking-[-0.03em] text-oxide">
                  {metric.delta}
                </p>
                <p className="tnum pt-2 text-[0.75rem] text-faint">
                  {metric.before} → {metric.after}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Index */}
      <ol className="lg:col-span-7">
        {CASE_STUDIES.map((item, index) => (
          <li key={item.slug}>
            <Link
              href={`/work/${item.slug}`}
              onMouseEnter={() => setActive(index)}
              onFocus={() => setActive(index)}
              className="group block border-t border-line py-8 last:border-b lg:py-10"
            >
              <div className="flex items-baseline gap-5 lg:gap-8">
                <span className="index-marker shrink-0 pt-2">
                  {String(index + 1).padStart(2, "0")}
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                    <h3 className="font-display text-[clamp(1.6rem,1.1rem+1.6vw,2.5rem)] leading-[1.05] tracking-[-0.03em] transition-transform duration-[600ms] ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-2">
                      {item.client}
                    </h3>
                    <span className="label">
                      {item.sector} · {item.location}
                    </span>
                  </div>

                  <p className="max-w-[46ch] pt-3 text-[0.9375rem] leading-relaxed text-soft pretty">
                    {item.headline}
                  </p>

                  {/* Mobile specimen */}
                  <div className="pt-6 lg:hidden">
                    <Plate study={item} className="aspect-[16/10] w-full" />
                  </div>

                  <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-5">
                    {item.metrics.slice(0, 2).map((metric) => (
                      <span key={metric.label} className="text-[0.8125rem] text-faint">
                        <span className="tnum text-oxide">{metric.delta}</span> {metric.label.toLowerCase()}
                      </span>
                    ))}
                  </div>
                </div>

                <svg
                  viewBox="0 0 20 12"
                  className="mt-3 hidden h-2.5 w-4 shrink-0 -translate-x-2 text-ink opacity-0 transition-[transform,opacity] duration-[600ms] ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:translate-x-0 group-hover:opacity-100 lg:block"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  aria-hidden
                >
                  <path d="M0 6h18M13 1l5 5-5 5" />
                </svg>
              </div>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
