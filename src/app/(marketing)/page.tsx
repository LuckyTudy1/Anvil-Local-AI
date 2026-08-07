import Link from "next/link";

import { FaqAccordion } from "@/components/marketing/faq-accordion";
import { Masthead } from "@/components/marketing/masthead";
import { Statement } from "@/components/marketing/statement";
import { WorkIndex } from "@/components/marketing/work-index";
import { Reveal } from "@/components/motion/reveal";
import { Arrow, ButtonLink } from "@/components/ui/button";
import { SectionHead } from "@/components/ui/primitives";
import { FAQS, PRINCIPLES, PROCESS, TESTIMONIALS } from "@/content/site";
import { CASE_STUDIES } from "@/content/work";
import { ENGAGEMENT_TIERS, INCLUDED_MAINTENANCE } from "@/lib/pricing";
import { formatMoney } from "@/lib/utils";
import { nextAvailableSlotLabel } from "@/server/booking-queries";

export const revalidate = 900;

export default async function HomePage() {
  const nextSlot = await nextAvailableSlotLabel();

  return (
    <>
      <Masthead nextSlot={nextSlot} />

      {/* ── What you get, and what it costs you ─────────────────────────
          Deliberately not a statistics band. A new studio has no track record
          to quote, and inventing one would undo the whole trust argument this
          site is built on. These are terms we set, not results we claim. */}
      <section className="border-b border-line">
        <div className="frame grid grid-cols-1 gap-px sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              value: "£0",
              label: "To see your finished website",
              note: "The whole thing, working, on a private link",
            },
            {
              value: "4",
              label: "Projects at a time, maximum",
              note: "The person you meet builds it",
            },
            {
              value: "6pm",
              label: "Weekday calls start",
              note: "Weekends from 10am — you're busy in the day",
            },
            {
              value: "Yours",
              label: "Domain, code and content",
              note: "Registered in your name, exportable, documented",
            },
          ].map((item, index) => (
            <Reveal key={item.label} delay={index * 80}>
              <div className="border-line py-10 lg:border-r lg:pr-8 lg:last:border-r-0">
                <p className="font-display text-[clamp(2rem,1.4rem+2vw,3.25rem)] leading-none tracking-[-0.04em]">
                  {item.value}
                </p>
                <p className="pt-4 text-[0.9375rem] text-ink">{item.label}</p>
                <p className="pt-1 text-[0.8125rem] text-faint">{item.note}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      <Statement />

      {/* ── Work ──────────────────────────────────────────────────────────
          While CASE_STUDIES is empty this says so plainly. A fabricated
          portfolio is the fastest way to lose a prospect who checks, and it
          would contradict everything the rest of this page argues. */}
      <section className="border-b border-line">
        <div className="frame band">
          {CASE_STUDIES.length > 0 ? (
            <>
              <Reveal>
                <SectionHead
                  index="03"
                  eyebrow="Selected work"
                  title={
                    <>
                      The work, and what
                      <br />
                      changed for them.
                    </>
                  }
                  lede="Case studies with the numbers left in — measured from the client's own analytics, published with their permission."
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
            </>
          ) : (
            <div className="grid gap-14 lg:grid-cols-12 lg:gap-16">
              <div className="lg:col-span-5">
                <Reveal>
                  <SectionHead
                    index="03"
                    eyebrow="The work"
                    title={
                      <>
                        We're new.
                        <br />
                        So there's no
                        <br />
                        portfolio yet.
                      </>
                    }
                    className="pb-8"
                  />
                </Reveal>
              </div>

              <div className="lg:col-span-6 lg:col-start-7">
                <Reveal delay={120}>
                  <div className="space-y-5 text-lede text-soft pretty">
                    <p>
                      Halden is a new studio. We could fill this page with stock mockups and
                      invented statistics — plenty do — but you would find out eventually, and
                      you would be right to hold it against us.
                    </p>
                    <p>
                      So here is the honest version: when we finish a project, and the client is
                      happy for us to publish it, this page will carry the real site, the real
                      numbers from their own analytics, and their own words about the experience.
                      Nothing before then.
                    </p>
                    <p className="text-ink">
                      In the meantime, the way we work is designed so that our lack of a portfolio
                      costs you nothing. You see your finished website before you decide anything.
                      If it isn't good enough, you walk away and it has cost you a form and two
                      conversations.
                    </p>
                  </div>
                </Reveal>

                <Reveal delay={200}>
                  <div className="flex flex-wrap items-center gap-4 pt-10">
                    <ButtonLink href="/book">
                      Be the first
                      <Arrow />
                    </ButtonLink>
                    <span className="text-[0.8125rem] text-faint">
                      Free to see it finished · No card required
                    </span>
                  </div>
                </Reveal>
              </div>
            </div>
          )}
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

      {/* ── Testimonials ──────────────────────────────────────────────────
          Renders only when real, approved client quotes exist. Never seeded. */}
      {TESTIMONIALS.length > 0 ? (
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
      ) : (
        /* No client quotes yet — so we state our terms instead of borrowing
           someone else's voice. Everything here is a commitment we control. */
        <section className="border-b border-line bg-sunken">
          <div className="frame band grid gap-14 lg:grid-cols-12 lg:gap-16">
            <div className="lg:col-span-4">
              <Reveal>
                <p className="label pb-6">
                  <span className="text-oxide">06</span> — What you're owed
                </p>
                <h2 className="text-title max-w-[13ch]">The terms, in writing.</h2>
                <p className="max-w-[38ch] pt-8 text-[0.9375rem] leading-relaxed text-soft pretty">
                  We have no client quotes to show you yet. Rather than borrow someone else's
                  voice, here is what we commit to — all of it within our control, and all of it
                  something you can hold us to.
                </p>
              </Reveal>
            </div>

            <div className="lg:col-span-7 lg:col-start-6">
              <ol className="border-t border-line">
                {[
                  ["Nothing to pay until the final review", "No deposit, no card, no commitment at any earlier stage."],
                  ["The finished site, not a mockup", "Real, working, on your own phone, before you decide."],
                  ["A fixed price, agreed out loud", "Confirmed on a call before any invoice is raised."],
                  ["Payment by invoice only", "There is no checkout here and we never ask for card details."],
                  ["Your domain in your own name", "We connect it. We never hold it."],
                  ["Everything handed over if you leave", "Code, content and documentation. Cleanly, and without argument."],
                  ...INCLUDED_MAINTENANCE.slice(0, 1).map((item) => [
                    "Small changes stay free while you host with us",
                    `${item}, and everything like it. We don't count them.`,
                  ]),
                ].map(([title, detail], index) => (
                  <Reveal key={title} delay={index * 60}>
                    <li className="flex items-baseline gap-5 border-b border-line py-5">
                      <span className="index-marker shrink-0 pt-1">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[1.0625rem] leading-snug text-ink">{title}</span>
                        <span className="block pt-1.5 text-[0.875rem] leading-relaxed text-soft">
                          {detail}
                        </span>
                      </span>
                    </li>
                  </Reveal>
                ))}
              </ol>
            </div>
          </div>
        </section>
      )}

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
