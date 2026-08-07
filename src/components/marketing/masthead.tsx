import Link from "next/link";

import { RevealLines, Reveal } from "@/components/motion/reveal";
import { Arrow, ButtonLink } from "@/components/ui/button";
import { SECTORS } from "@/content/site";
import { BRAND } from "@/lib/brand";

/**
 * The masthead.
 *
 * Not a hero. There is no centred headline over a background image, no
 * floating shapes, and no scroll cue. It is laid out as the front sheet of a
 * drawing set: setting-out lines behind, the title block bottom-right, and the
 * statement occupying the space it deserves.
 */
export function Masthead({ nextSlot }: { nextSlot?: string | null }) {
  return (
    <section className="relative min-h-[92svh] overflow-hidden border-b border-line pt-[72px]">
      {/* Setting-out grid — hairlines at the column positions used all site. */}
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <div className="frame h-full">
          <div className="grid h-full grid-cols-4 lg:grid-cols-12">
            {Array.from({ length: 12 }).map((_, index) => (
              <div
                key={index}
                className={`border-l border-line/60 ${index >= 4 ? "hidden lg:block" : ""} ${
                  index === 11 ? "border-r" : ""
                }`}
              />
            ))}
          </div>
        </div>
      </div>
      <div className="grain pointer-events-none absolute inset-0" aria-hidden />

      <div className="frame relative flex min-h-[calc(92svh-72px)] flex-col justify-between pb-10 pt-16 lg:pt-24">
        {/* Upper: the statement */}
        <div className="grid gap-10 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-8">
            <Reveal>
              <p className="label flex items-center gap-3 pb-8">
                <span className="inline-block h-px w-8 bg-oxide" />
                {BRAND.descriptor}
                {BRAND.location ? ` · ${BRAND.location}` : ""}
              </p>
            </Reveal>

            <h1 className="text-hero font-display">
              <RevealLines
                lines={[
                  <span key="1" className="block">
                    Websites
                  </span>,
                  <span key="2" className="block">
                    built like
                  </span>,
                  <span key="3" className="block italic text-oxide" style={{ fontVariationSettings: '"WONK" 1, "SOFT" 0' }}>
                    architecture.
                  </span>,
                ]}
                delay={120}
              />
            </h1>
          </div>

          {/* Title block, bottom-aligned like a drawing sheet's */}
          <div className="flex flex-col justify-end lg:col-span-4 lg:col-start-9">
            <Reveal delay={520}>
              <div className="border-t border-ink pt-5">
                {/* Only statements of policy — nothing that claims a history
                    or a track record the studio does not yet have. */}
                <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5">
                  {[
                    ...(BRAND.location ? [["Practice", `${BRAND.location}, UK`]] : []),
                    ["Capacity", "Four projects at a time"],
                    ["Method", "Bespoke — never templated"],
                    ["Terms", "See it finished, then pay"],
                  ].map(([label, value]) => (
                    <div key={label} className="contents">
                      <dt className="label pt-[3px]">{label}</dt>
                      <dd className="text-[0.875rem] leading-snug text-ink">{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </Reveal>
          </div>
        </div>

        {/* Lower: lede and actions */}
        <div className="grid gap-10 pt-16 lg:grid-cols-12 lg:gap-8 lg:pt-24">
          <div className="lg:col-span-5">
            <Reveal delay={620}>
              <p className="max-w-[44ch] text-lede text-soft pretty">
                We design and build the whole website first — properly finished, on your phone, in
                your hands — and show it to you before a single pound changes hands. If it isn't
                right, you walk away owing nothing.
              </p>
            </Reveal>
          </div>

          <div className="flex flex-col justify-end gap-5 lg:col-span-4 lg:col-start-7">
            <Reveal delay={700}>
              <div className="flex flex-wrap items-center gap-4">
                <ButtonLink href="/book" size="lg">
                  Book your discovery call
                  <Arrow />
                </ButtonLink>
                <Link
                  href="/work"
                  className="link-wipe text-[0.9375rem] text-soft transition-colors duration-300 hover:text-ink"
                >
                  See the work
                </Link>
              </div>
            </Reveal>
          </div>

          <div className="flex flex-col justify-end lg:col-span-3">
            <Reveal delay={780}>
              <div className="border-t border-line pt-4">
                <p className="label pb-2">Next availability</p>
                <p className="text-[0.9375rem] text-ink">
                  {nextSlot ?? "Evenings from 6pm · Weekends from 10am"}
                </p>
              </div>
            </Reveal>
          </div>
        </div>
      </div>

      {/* Sector ticker — unglamorous on purpose. These are the actual clients. */}
      <div className="relative border-t border-line py-4">
        <div className="mask-fade-r flex overflow-hidden">
          <div className="flex shrink-0 animate-[marquee_54s_linear_infinite] items-center gap-10 pr-10">
            {[...SECTORS, ...SECTORS].map((sector, index) => (
              <span key={`${sector}-${index}`} className="label whitespace-nowrap">
                {sector}
                <span className="pl-10 text-oxide">·</span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
