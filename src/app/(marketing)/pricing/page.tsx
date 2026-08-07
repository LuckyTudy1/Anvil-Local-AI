import type { Metadata } from "next";

import { FaqAccordion } from "@/components/marketing/faq-accordion";
import { Reveal } from "@/components/motion/reveal";
import { Arrow, ButtonLink } from "@/components/ui/button";
import { Panel, SectionHead } from "@/components/ui/primitives";
import { FAQS } from "@/content/site";
import { ADD_ONS, BILLABLE_CHANGE_EXAMPLES, ENGAGEMENT_TIERS, HOSTING_PLANS, INCLUDED_MAINTENANCE } from "@/lib/pricing";
import { formatMoney } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "What a bespoke website actually costs, with hosting and maintenance set out in full. The exact figure is agreed after you've seen the finished site.",
};

export default function PricingPage() {
  return (
    <>
      {/* Engagements */}
      <section className="frame band-tight pt-[120px]">
        <Reveal>
          <SectionHead
            eyebrow="Pricing guide"
            title="What things cost."
            lede="Real figures rather than 'from £499'. Every project is quoted individually — and the number is agreed out loud, on a call, after you have seen the finished website."
            className="max-w-3xl pb-16"
          />
        </Reveal>

        <div className="grid gap-px border-t border-line lg:grid-cols-3">
          {ENGAGEMENT_TIERS.map((tier, index) => (
            <Reveal key={tier.key} delay={index * 90}>
              <article className="flex h-full flex-col border-b border-line py-10 lg:border-r lg:pr-10 lg:last:border-r-0">
                <div className="flex items-baseline justify-between gap-4">
                  <h2 className="font-display text-heading">{tier.name}</h2>
                  <span className="label">{tier.duration}</span>
                </div>

                <p className="pt-6 font-display text-[clamp(1.75rem,1.3rem+1.4vw,2.5rem)] leading-none tracking-[-0.035em]">
                  {formatMoney(tier.fromPence)}
                  <span className="pl-2 font-sans text-[0.875rem] tracking-normal text-faint">
                    {tier.toPence ? `– ${formatMoney(tier.toPence)}` : "and up"}
                  </span>
                </p>

                <p className="pt-3 text-[0.75rem] text-faint">{tier.suitedTo}</p>

                <p className="max-w-[40ch] pt-6 text-[0.9375rem] leading-relaxed text-soft pretty">
                  {tier.summary}
                </p>
                <p className="pt-5 text-[0.875rem] italic leading-relaxed text-oxide pretty">
                  {tier.distinction}
                </p>

                <ul className="flex flex-col gap-2.5 pt-8">
                  {tier.includes.map((item) => (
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
          <Panel tone="sunken" className="mt-12 border-l-2 border-l-positive p-6">
            <p className="label pb-2 text-positive">Before you pay any of it</p>
            <p className="max-w-[80ch] text-[0.9375rem] leading-relaxed text-soft pretty">
              You see the finished website first, free, and only then do we agree the price. If it
              is not right for you, you walk away owing nothing. Payment happens on an invoice we
              email you — there is no checkout on this website and we never ask for card details.
            </p>
          </Panel>
        </Reveal>
      </section>

      {/* Hosting */}
      <section className="border-y border-line bg-sunken">
        <div className="frame band-tight">
          <Reveal>
            <SectionHead
              eyebrow="Hosting"
              title="Or we look after it."
              lede="Entirely optional — you can take the finished site and host it wherever you like. Billed once a year by invoice, and it renews only if you let it."
              className="max-w-3xl pb-16"
            />
          </Reveal>

          <div className="grid gap-px border-t border-line lg:grid-cols-3">
            {HOSTING_PLANS.map((plan, index) => (
              <Reveal key={plan.key} delay={index * 90}>
                <article className="flex h-full flex-col border-b border-line py-10 lg:border-r lg:pr-10 lg:last:border-r-0">
                  <h3 className="font-display text-heading">{plan.name}</h3>
                  <p className="pt-5 font-display text-[2rem] leading-none tracking-[-0.035em]">
                    {formatMoney(plan.annualPence)}
                    <span className="pl-1.5 font-sans text-[0.875rem] tracking-normal text-faint">/year</span>
                  </p>
                  <p className="max-w-[38ch] pt-5 text-[0.9375rem] leading-relaxed text-soft pretty">
                    {plan.summary}
                  </p>
                  <ul className="flex flex-col gap-2.5 pt-7">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex gap-3 text-[0.8125rem] text-soft">
                        <span className="mt-[9px] h-px w-3 shrink-0 bg-moss" aria-hidden />
                        {feature}
                      </li>
                    ))}
                  </ul>
                </article>
              </Reveal>
            ))}
          </div>

          <div className="grid gap-8 pt-12 lg:grid-cols-2">
            <Reveal>
              <Panel className="h-full border-l-2 border-l-positive p-6">
                <p className="label pb-4 text-positive">Free, for as long as you host with us</p>
                <ul className="grid gap-2 text-[0.875rem] text-soft sm:grid-cols-2">
                  {INCLUDED_MAINTENANCE.map((item) => (
                    <li key={item} className="flex gap-3">
                      <span className="mt-[9px] h-px w-3 shrink-0 bg-positive" aria-hidden />
                      {item}
                    </li>
                  ))}
                </ul>
                <p className="pt-5 text-[0.8125rem] text-faint">We don't count them and we don't bill for them.</p>
              </Panel>
            </Reveal>

            <Reveal delay={100}>
              <Panel className="h-full border-l-2 border-l-oxide p-6">
                <p className="label pb-4 text-oxide">Quoted before any work starts</p>
                <ul className="grid gap-2 text-[0.875rem] text-soft sm:grid-cols-2">
                  {BILLABLE_CHANGE_EXAMPLES.map((item) => (
                    <li key={item} className="flex gap-3">
                      <span className="mt-[9px] h-px w-3 shrink-0 bg-oxide" aria-hidden />
                      {item}
                    </li>
                  ))}
                </ul>
                <p className="pt-5 text-[0.8125rem] text-faint">
                  You approve a fixed price first. Invoiced separately once it's done.
                </p>
              </Panel>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Add-ons */}
      <section className="frame band-tight">
        <Reveal>
          <SectionHead eyebrow="Add-ons" title="Everything else." className="max-w-3xl pb-14" />
        </Reveal>

        <ul className="border-t border-line">
          {ADD_ONS.map((addOn, index) => (
            <Reveal key={addOn.key} delay={index * 40}>
              <li className="flex flex-wrap items-baseline gap-x-8 gap-y-2 border-b border-line py-5">
                <span className="w-52 shrink-0 text-[1.0625rem] text-ink">{addOn.label}</span>
                <span className="min-w-0 flex-1 text-[0.875rem] leading-relaxed text-soft">
                  {addOn.description}
                </span>
                <span className="tnum shrink-0 text-[0.9375rem] text-ink">
                  {addOn.fromPence === 0 ? (
                    <span className="text-positive">Included</span>
                  ) : (
                    <>
                      from {formatMoney(addOn.fromPence)}
                      <span className="pl-1 text-[0.75rem] text-faint">
                        {addOn.cadence === "annual" ? "/year" : ""}
                      </span>
                    </>
                  )}
                </span>
              </li>
            </Reveal>
          ))}
        </ul>

        <Reveal>
          <div className="flex flex-wrap items-center gap-4 pt-12">
            <ButtonLink href="/book" size="lg">
              Get a real number
              <Arrow />
            </ButtonLink>
            <span className="text-[0.8125rem] text-faint">
              Quoted after discovery · Agreed after you've seen it
            </span>
          </div>
        </Reveal>
      </section>

      {/* Money questions */}
      <section className="border-t border-line bg-sunken">
        <div className="frame band-tight grid gap-14 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-4">
            <Reveal>
              <SectionHead eyebrow="Money" title="The awkward questions." className="pb-6" />
            </Reveal>
          </div>
          <div className="lg:col-span-7 lg:col-start-6">
            <FaqAccordion faqs={FAQS.filter((faq) => faq.category === "Money")} showFilter={false} />
          </div>
        </div>
      </section>
    </>
  );
}
