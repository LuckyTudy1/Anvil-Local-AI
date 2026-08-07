import type { Metadata } from "next";

import { Reveal } from "@/components/motion/reveal";
import { Arrow, ButtonLink } from "@/components/ui/button";
import { Panel, SectionHead } from "@/components/ui/primitives";
import { ADD_ONS, BILLABLE_CHANGE_EXAMPLES, HOSTING_PLANS, INCLUDED_MAINTENANCE } from "@/lib/pricing";
import { formatMoney } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Services",
  description:
    "Website design and build, managed hosting, maintenance, and the add-ons around them. What each one includes and what it costs.",
};

const CORE = [
  {
    index: "01",
    title: "Design & build",
    body: "The main thing we do. Strategy, art direction, copy, design and code — one studio, start to finish, composed for your business rather than assembled from a theme. You see it finished before you pay.",
    points: ["Discovery and written strategy", "Bespoke design, no templates", "Built for speed and accessibility", "Content management where you need it"],
  },
  {
    index: "02",
    title: "Managed hosting",
    body: "Optional. We host, monitor, back up and patch the site so you never think about a server. Billed once a year by invoice, and it includes free minor changes for as long as you stay.",
    points: ["UK edge hosting with global CDN", "SSL issued and auto-renewed", "Daily backups and uptime monitoring", "Domain connection and DNS"],
  },
  {
    index: "03",
    title: "Maintenance",
    body: "Small changes stay free while you host with us — we don't count them. Bigger work is quoted before anything starts, so a change never arrives as a surprise on an invoice.",
    points: ["Text, images and small tweaks — free", "Bug fixes and patching — free", "New pages and features — quoted first", "Everything tracked in your portal"],
  },
];

export default function ServicesPage() {
  return (
    <>
      <section className="frame band-tight pt-[120px]">
        <Reveal>
          <SectionHead
            eyebrow="Services"
            title="Three things, done properly."
            lede="A website that is genuinely yours, somewhere reliable to put it, and someone who looks after it afterwards."
            className="max-w-3xl pb-16"
          />
        </Reveal>

        <div className="grid gap-px border-t border-line lg:grid-cols-3">
          {CORE.map((service, index) => (
            <Reveal key={service.index} delay={index * 90}>
              <article className="flex h-full flex-col border-b border-line py-10 lg:border-r lg:pr-10 lg:last:border-r-0">
                <span className="index-marker">{service.index}</span>
                <h2 className="pt-4 font-display text-heading">{service.title}</h2>
                <p className="max-w-[40ch] pt-5 text-[0.9375rem] leading-relaxed text-soft pretty">
                  {service.body}
                </p>
                <ul className="flex flex-col gap-2.5 pt-7">
                  {service.points.map((point) => (
                    <li key={point} className="flex gap-3 text-[0.8125rem] text-soft">
                      <span className="mt-[9px] h-px w-3 shrink-0 bg-oxide" aria-hidden />
                      {point}
                    </li>
                  ))}
                </ul>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      <section id="hosting" className="border-y border-line bg-sunken scroll-mt-24">
        <div className="frame band-tight">
          <Reveal>
            <SectionHead
              eyebrow="Hosting"
              title="You own the domain. We hold the keys, not the deeds."
              lede="Buy your domain in your own name at any registrar and we'll connect it. We won't register it for you — domains held by agencies are how businesses end up hostage to a former supplier."
              className="max-w-3xl pb-16"
            />
          </Reveal>

          <div className="grid gap-px border-t border-line lg:grid-cols-3">
            {HOSTING_PLANS.map((plan, index) => (
              <Reveal key={plan.key} delay={index * 90}>
                <article className="flex h-full flex-col border-b border-line py-10 lg:border-r lg:pr-10 lg:last:border-r-0">
                  <div className="flex items-baseline justify-between gap-4">
                    <h3 className="font-display text-heading">{plan.name}</h3>
                    <span className="tnum text-[0.9375rem] text-oxide">
                      {formatMoney(plan.annualPence)}<span className="text-faint">/yr</span>
                    </span>
                  </div>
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
        </div>
      </section>

      <section id="maintenance" className="frame band-tight scroll-mt-24">
        <Reveal>
          <SectionHead
            eyebrow="Maintenance"
            title="Free means free."
            lede="Every hosting client gets minor changes at no cost, for as long as they stay. We don't log them against an allowance and we don't send a bill at the end of the year."
            className="max-w-3xl pb-14"
          />
        </Reveal>

        <div className="grid gap-8 lg:grid-cols-2">
          <Reveal>
            <Panel className="h-full border-l-2 border-l-positive p-6">
              <p className="label pb-4 text-positive">Included, always</p>
              <ul className="grid gap-2.5 text-[0.9375rem] text-soft">
                {INCLUDED_MAINTENANCE.map((item) => (
                  <li key={item} className="flex gap-3">
                    <span className="mt-[10px] h-px w-3 shrink-0 bg-positive" aria-hidden />
                    {item}
                  </li>
                ))}
              </ul>
            </Panel>
          </Reveal>

          <Reveal delay={100}>
            <Panel className="h-full border-l-2 border-l-oxide p-6">
              <p className="label pb-4 text-oxide">Quoted first, always</p>
              <ul className="grid gap-2.5 text-[0.9375rem] text-soft">
                {BILLABLE_CHANGE_EXAMPLES.map((item) => (
                  <li key={item} className="flex gap-3">
                    <span className="mt-[10px] h-px w-3 shrink-0 bg-oxide" aria-hidden />
                    {item}
                  </li>
                ))}
              </ul>
              <p className="pt-5 text-[0.8125rem] leading-relaxed text-faint">
                You approve a fixed price before a line of work is done, and the invoice comes
                separately once it's finished.
              </p>
            </Panel>
          </Reveal>
        </div>
      </section>

      <section className="border-t border-line">
        <div className="frame band-tight">
          <Reveal>
            <SectionHead eyebrow="Add-ons" title="If you need them." className="max-w-3xl pb-14" />
          </Reveal>

          <ul className="border-t border-line">
            {ADD_ONS.map((addOn, index) => (
              <Reveal key={addOn.key} delay={index * 40}>
                <li className="flex flex-wrap items-baseline gap-x-8 gap-y-2 border-b border-line py-5">
                  <span className="w-52 shrink-0 text-[1.0625rem] text-ink">{addOn.label}</span>
                  <span className="min-w-0 flex-1 text-[0.875rem] leading-relaxed text-soft">
                    {addOn.description}
                  </span>
                  <span className="tnum shrink-0 text-[0.9375rem]">
                    {addOn.fromPence === 0 ? (
                      <span className="text-positive">Included</span>
                    ) : (
                      <>from {formatMoney(addOn.fromPence)}</>
                    )}
                  </span>
                </li>
              </Reveal>
            ))}
          </ul>

          <Reveal>
            <div className="pt-12">
              <ButtonLink href="/book" size="lg">
                Talk it through
                <Arrow />
              </ButtonLink>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
