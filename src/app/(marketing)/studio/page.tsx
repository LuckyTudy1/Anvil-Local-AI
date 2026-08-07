import type { Metadata } from "next";

import { Reveal } from "@/components/motion/reveal";
import { Arrow, ButtonLink } from "@/components/ui/button";
import { SectionHead } from "@/components/ui/primitives";
import { PRINCIPLES } from "@/content/site";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Studio",
  description:
    "Halden is a bespoke web design studio working with four clients at a time. What we commit to, and why we work the way we do.",
};

export default function StudioPage() {
  return (
    <>
      <section className="frame band-tight pt-[120px]">
        <div className="grid gap-14 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-5">
            <Reveal>
              <SectionHead eyebrow="The studio" title="Halden." className="pb-8" />
              <p className="label">{BRAND.etymology}</p>
            </Reveal>
          </div>

          <div className="lg:col-span-6 lg:col-start-7">
            <Reveal delay={100}>
              <div className="space-y-6 text-lede text-soft pretty">
                <p>
                  Halden is a bespoke web design studio. We take on four projects at a time and
                  build each one from nothing — no themes, no page builders, no library of layouts
                  we reach for when a deadline gets close.
                </p>
                <p>
                  We are new. That is worth stating plainly, because most studio pages are written
                  to imply a couple of decades of history whether or not there is any. What we have
                  instead is a way of working that puts the risk on us rather than on you: we build
                  your entire website first and show it to you finished, before a penny changes
                  hands.
                </p>
                <p className="text-ink">
                  If it isn't good enough, you walk away and it has cost you a form and two
                  conversations. We would rather earn a portfolio that way than fabricate one.
                </p>
              </div>
            </Reveal>

            <Reveal delay={180}>
              <div className="flex flex-wrap items-center gap-4 pt-10">
                <ButtonLink href="/book" size="lg">
                  Book a discovery call
                  <Arrow />
                </ButtonLink>
                <a href={`mailto:${BRAND.email}`} className="link-wipe text-[0.9375rem] text-soft">
                  {BRAND.email}
                </a>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      <section className="relative overflow-hidden border-y border-line bg-inverse text-ink-inverse">
        <div className="grain pointer-events-none absolute inset-0" aria-hidden />
        <div className="frame relative band-tight">
          <Reveal>
            <p className="label pb-6 text-ink-inverse/50">What we commit to</p>
            <h2 className="text-title max-w-[16ch]">Six things we won't compromise on.</h2>
            <p className="max-w-[52ch] pt-6 text-[0.9375rem] leading-relaxed text-ink-inverse/55 pretty">
              All of these are within our control, which is the point — they are promises you can
              hold us to rather than claims about a past you cannot check.
            </p>
          </Reveal>

          <div className="grid gap-x-16 gap-y-12 pt-16 lg:grid-cols-2">
            {PRINCIPLES.map((principle, index) => (
              <Reveal key={principle.index} delay={(index % 2) * 90}>
                <article className="flex gap-6 border-t border-line-inverse pt-6">
                  <span className="index-marker shrink-0 pt-1.5">{principle.index}</span>
                  <div>
                    <h3 className="font-display text-heading">{principle.title}</h3>
                    <p className="max-w-[48ch] pt-4 text-[0.9375rem] leading-[1.75] text-ink-inverse/60 pretty">
                      {principle.body}
                    </p>
                  </div>
                </article>
              </Reveal>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
