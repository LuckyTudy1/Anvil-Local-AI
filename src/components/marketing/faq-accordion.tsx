"use client";

import { useState } from "react";

import { FAQS, FAQ_CATEGORIES, type Faq } from "@/content/site";
import { cn } from "@/lib/utils";

/**
 * Questions.
 *
 * Filtered by category, opened one at a time. The panel animates on
 * grid-template-rows rather than max-height, so the transition is exactly as
 * long as the content is tall — no guessed pixel ceiling that clips a long
 * answer or lingers on a short one.
 */
export function FaqAccordion({ faqs = FAQS, showFilter = true }: { faqs?: Faq[]; showFilter?: boolean }) {
  const [category, setCategory] = useState<string>("All");
  const [open, setOpen] = useState<number | null>(0);

  const visible = category === "All" ? faqs : faqs.filter((faq) => faq.category === category);

  return (
    <div>
      {showFilter ? (
        <div className="flex flex-wrap gap-2 pb-10">
          {["All", ...FAQ_CATEGORIES].map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => {
                setCategory(option);
                setOpen(0);
              }}
              className={cn(
                "border px-3.5 py-1.5 font-mono text-[0.6875rem] uppercase tracking-[0.14em] transition-colors duration-300",
                category === option
                  ? "border-ink bg-ink text-paper"
                  : "border-line-strong text-faint hover:border-ink hover:text-ink",
              )}
            >
              {option}
            </button>
          ))}
        </div>
      ) : null}

      <dl>
        {visible.map((faq, index) => {
          const isOpen = open === index;
          return (
            <div key={faq.question} className="border-t border-line last:border-b">
              <dt>
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : index)}
                  aria-expanded={isOpen}
                  className="group flex w-full items-start gap-5 py-6 text-left"
                >
                  <span className="index-marker shrink-0 pt-2 tabular-nums">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span
                    className={cn(
                      "flex-1 font-display text-[clamp(1.1rem,0.95rem+0.6vw,1.5rem)] leading-snug tracking-[-0.02em] transition-colors duration-300",
                      isOpen ? "text-ink" : "text-ink/80 group-hover:text-ink",
                    )}
                  >
                    {faq.question}
                  </span>
                  {/* A plus that becomes a minus — one rotating stroke. */}
                  <span className="relative mt-3 grid h-3 w-3 shrink-0 place-items-center">
                    <span className="absolute h-px w-3 bg-ink" />
                    <span
                      className={cn(
                        "absolute h-3 w-px bg-ink transition-transform duration-[450ms] ease-[cubic-bezier(0.16,1,0.3,1)]",
                        isOpen ? "rotate-90 scale-0" : "rotate-0 scale-100",
                      )}
                    />
                  </span>
                </button>
              </dt>
              <dd
                className={cn(
                  "grid transition-[grid-template-rows,opacity] duration-[550ms] ease-[cubic-bezier(0.16,1,0.3,1)]",
                  isOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
                )}
              >
                <div className="overflow-hidden">
                  <p className="max-w-[62ch] pb-8 pl-[calc(1.5rem+1.25rem)] text-[0.9375rem] leading-[1.75] text-soft pretty">
                    {faq.answer}
                  </p>
                </div>
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
