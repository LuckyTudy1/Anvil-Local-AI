import Link from "next/link";

import { FaqAccordion } from "@/components/marketing/faq-accordion";
import { Masthead } from "@/components/marketing/masthead";
import { Statement } from "@/components/marketing/statement";
import { WorkIndex } from "@/components/marketing/work-index";
import { CountUp, Reveal } from "@/components/motion/reveal";
import { Arrow, ButtonLink } from "@/components/ui/button";
import { SectionHead } from "@/components/ui/primitives";
import { FAQS, PRINCIPLES, PROCESS, TESTIMONIALS } from "@/content/site";
import { PRACTICE_FIGURES } from "@/content/work";
import { ENGAGEMENT_TIERS } from "@/lib/pricing";
import { formatMoney } from "@/lib/utils";
import { nextAvailableSlotLabel } from "@/server/booking-queries";

export const revalidate = 900;

export default async function HomePage() {
  const nextSlot = await nextAvailableSlotLabel();

  return (
    <>
      <Masthead nextSlot={nextSlot} />

      {/* ── Figures ─────────────────────────────────────────────────────── */}
      <section className="border-b border-line">
        <div className="frame grid grid-cols-2 gap-px lg:grid-cols-4">
          {PRACTICE_FIGURES.map((figure, index) => (
            <Reveal key={figure.label} delay={index * 80}>
              <div className="border-line py-10 lg:border-r lg:pr-8 lg:last:border-r-0">
                <p className="font-display text-[clamp(2rem,1.4rem+2vw,3.25rem)] leading-none tracking-[-0.04em]">
                  {figure.value === "94" ? <CountUp to={94} /> : figure.value}
                </p>
                <p className="pt-4 text-[0.9375rem] text-ink">{figure.label}</p>
                <p className="pt-1 text-[0.8125rem] text-faint">{figure.note}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      <Statement />

      {/* ── Work ────────────────────────────────────────────────────────── */}
      <section className="border-b border-line">
        <div className="frame band">
          <Reveal>
            <SectionHead
              index="03"
              eyebrow="Selected work"
              title={
                <>
                  Four businesses, and
                  <br />
                  what changed for them.
                </>
              }
              lede="Case studies with the numbers left in — including the ones that went down, because on a good project half the metrics should."
              className="max-w-3xl pb-16"
            />
          </Reveal>

          <WorkIndex />

          <Reveal>
            <div className="flex justify-start pt-14">
              <ButtonLink href="/work" variant="secondary">
                All case studies
                <Arrow />
              </ButtonLink>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ── Principles ──────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden border-b border-line bg-inverse text-ink-inverse">
        <div className="grain pointer-events-none absolute inset-0" aria-hidden />
        <div className="frame relative band">
          <Reveal>
            <p className="label pb-6 text-ink-inverse/50">
              <span className="text-oxide">04</span> — How we operate
            </p>
            <h2 className="text-title max-w-[16ch]">Six things we won't compromise on.</h2>
          </Reveal>

          <div className="grid gap-x-16 gap-y-12 pt-16 lg:grid-cols-2 lg:pt-24">
            {PRINCIPLES.map((principle, index) => (
              <Reveal key={principle.index} delay={(index % 2) * 100}>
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

      {/* ── Process ─────────────────────────────────────────────────────── */}
      <section className="border-b border-line">
        <div className="frame band">
          <Reveal>
            <SectionHead
              index="05"
              eyebrow="The process"
              title={
                <>
                  Seven stages.
                  <br />
                  Five of them free.
                </>
              }
              lede="From first form to live website, with the commercial position stated at every step so you always know exactly where you stand."
              className="max-w-3xl pb-16"
            />
          </Reveal>

          <ol className="border-t border-line">
            {PROCESS.map((stage, index) => (
              <Reveal key={stage.index} delay={index * 50}>
                <li className="group grid gap-4 border-b border-line py-8 lg:grid-cols-12 lg:gap-8 lg:py-10">
                  <div className="flex items-baseline gap-5 lg:col-span-4">
                    <span className="index-marker pt-1.5">{stage.index}</span>
                    <div>
                      <h3 className="font-display text-heading leading-none">{stage.name}</h3>
                      <p className="label pt-2.5">{stage.duration}</p>
                    </div>
                  </div>

                  <div className="lg:col-span-5">
                    <p className="text-[1.0625rem] leading-snug text-ink">{stage.summary}</p>
                    <p className="max-w-[52ch] pt-3 text-[0.875rem] leading-relaxed text-soft pretty">
                      {stage.detail}
                    </p>
                  </div>

                  <div className="lg:col-span-3">
                    <p
                      className={`text-[0.8125rem] leading-relaxed ${
                        stage.commercial.startsWith("Free") || stage.commercial.startsWith("Still")
                          ? "text-positive"
                          : "text-oxide"
                      }`}
                    >
                      {stage.commercial}
                    </p>
                  </div>
                </li>
              </Reveal>
            ))}
          </ol>

          <Reveal>
            <div className="pt-12">
              <ButtonLink href="/process" variant="secondary">
                The process in full
                <Arrow />
              </ButtonLink>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ── Testimonials ────────────────────────────────────────────────── */}
      <section className="border-b border-line bg-sunken">
        <div className="frame band">
          <Reveal>
            <p className="label pb-14">
              <span className="text-oxide">06</span> — In their words
            </p>
          </Reveal>

          <div className="columns-1 gap-x-14 lg:columns-2 [&>*]:break-inside-avoid">
            {TESTIMONIALS.map((testimonial, index) => (
              <Reveal key={testimonial.name} delay={(index % 2) * 90}>
                <figure className="mb-12 border-t border-line-strong pt-6">
                  <blockquote className="font-display text-[clamp(1.125rem,1rem+0.6vw,1.5rem)] leading-[1.4] tracking-[-0.02em] pretty">
                    “{testimonial.quote}”
                  </blockquote>
                  <figcaption className="flex flex-wrap items-baseline gap-x-3 pt-5">
                    <span className="text-[0.875rem] text-ink">{testimonial.name}</span>
                    <span className="label">
                      {testimonial.role}, {testimonial.company}
                    </span>
                    {testimonial.slug ? (
                      <Link
                        href={`/work/${testimonial.slug}`}
                        className="link-wipe text-[0.8125rem] text-oxide"
                      >
                        Read the study
                      </Link>
                    ) : null}
                  </figcaption>
                </figure>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ── Pricing guide ───────────────────────────────────────────────── */}
      <section className="border-b border-line">
        <div className="frame band">
          <Reveal>
            <SectionHead
              index="07"
              eyebrow="Pricing guide"
              title="What things cost, roughly."
              lede="Real figures, not 'from £499'. The exact number is agreed on the final review call, after you have seen the finished website."
              className="max-w-3xl pb-16"
            />
          </Reveal>

          <div className="grid gap-px border-t border-line lg:grid-cols-3">
            {ENGAGEMENT_TIERS.map((tier, index) => (
              <Reveal key={tier.key} delay={index * 100}>
                <article className="flex h-full flex-col border-b border-line py-10 lg:border-r lg:pr-10 lg:last:border-r-0">
                  <div className="flex items-baseline justify-between gap-4">
                    <h3 className="font-display text-heading">{tier.name}</h3>
                    <span className="label">{tier.duration}</span>
                  </div>

                  <p className="pt-6 font-display text-[clamp(1.75rem,1.3rem+1.4vw,2.5rem)] leading-none tracking-[-0.035em]">
                    {formatMoney(tier.fromPence)}
                    <span className="pl-2 font-sans text-[0.875rem] tracking-normal text-faint">
                      {tier.toPence ? `– ${formatMoney(tier.toPence)}` : "and up"}
                    </span>
                  </p>

                  <p className="max-w-[40ch] pt-6 text-[0.9375rem] leading-relaxed text-soft pretty">
                    {tier.summary}
                  </p>

                  <p className="pt-6 text-[0.875rem] italic leading-relaxed text-oxide pretty">
                    {tier.distinction}
                  </p>

                  <ul className="flex flex-col gap-2.5 pt-8">
                    {tier.includes.slice(0, 5).map((item) => (
                      <li key={item} className="flex gap-3 text-[0.8125rem] text-soft">
                        <span className="mt-[9px] h-px w-3 shrink-0 bg-oxide" aria-hidden />
                        {item}
                      </li>
                    ))}
                  </ul>
                </article>
              </Reveal>
            ))}
          </div>

          <Reveal>
            <div className="flex flex-wrap items-center gap-6 pt-12">
              <ButtonLink href="/pricing" variant="secondary">
                Full pricing breakdown
                <Arrow />
              </ButtonLink>
              <p className="text-[0.8125rem] text-faint">
                Hosting from {formatMoney(24000)}/year · Minor changes always free
              </p>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ── Questions ───────────────────────────────────────────────────── */}
      <section>
        <div className="frame band grid gap-14 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-4">
            <Reveal>
              <p className="label pb-6">
                <span className="text-oxide">08</span> — Questions
              </p>
              <h2 className="text-title max-w-[12ch]">The things people ask.</h2>
              <p className="max-w-[36ch] pt-8 text-[0.9375rem] leading-relaxed text-soft pretty">
                Mostly about the money, which is fair — the arrangement is unusual enough that
                people assume there is a catch.
              </p>
              <div className="pt-8">
                <ButtonLink href="/faq" variant="secondary" size="sm">
                  All questions
                  <Arrow />
                </ButtonLink>
              </div>
            </Reveal>
          </div>

          <div className="lg:col-span-7 lg:col-start-6">
            <FaqAccordion faqs={FAQS.slice(0, 6)} showFilter={false} />
          </div>
        </div>
      </section>
    </>
  );
}
