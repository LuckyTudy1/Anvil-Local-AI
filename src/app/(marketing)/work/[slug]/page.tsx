import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Plate } from "@/components/marketing/plate";
import { Reveal } from "@/components/motion/reveal";
import { Arrow, ButtonLink } from "@/components/ui/button";
import { CASE_STUDIES, CASE_STUDY_BY_SLUG } from "@/content/work";

export function generateStaticParams() {
  return CASE_STUDIES.map((study) => ({ slug: study.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const study = CASE_STUDY_BY_SLUG[slug];
  if (!study) return { title: "Not found" };
  return { title: study.client, description: study.headline };
}

export default async function CaseStudyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const study = CASE_STUDY_BY_SLUG[slug];
  if (!study) notFound();

  return (
    <article className="pt-[120px]">
      <header className="frame band-tight">
        <Reveal>
          <p className="label flex flex-wrap items-center gap-3 pb-8">
            <span className="inline-block h-px w-8 bg-oxide" />
            {study.sector} · {study.location} · {study.year}
          </p>
          <h1 className="text-display max-w-[14ch]">{study.client}</h1>
          <p className="max-w-[56ch] pt-8 text-lede text-soft pretty">{study.headline}</p>
        </Reveal>
      </header>

      <div className="frame">
        <Reveal>
          <Plate study={study} className="aspect-[16/9] w-full" />
        </Reveal>
      </div>

      {/* Measured outcomes */}
      <section className="frame band-tight">
        <p className="label pb-8">Measured outcomes</p>
        <div className="grid gap-x-8 gap-y-10 border-t border-line pt-10 sm:grid-cols-2 lg:grid-cols-4">
          {study.metrics.map((metric, index) => (
            <Reveal key={metric.label} delay={index * 80}>
              <div>
                <p className="label pb-3">{metric.label}</p>
                <p className="font-display text-[clamp(1.75rem,1.3rem+1.6vw,2.75rem)] leading-none tracking-[-0.035em] text-oxide">
                  {metric.delta}
                </p>
                <p className="tnum pt-3 text-[0.8125rem] text-faint">
                  {metric.before} → {metric.after}
                </p>
              </div>
            </Reveal>
          ))}
        </div>
        <p className="pt-8 text-[0.75rem] text-faint">
          Figures taken from the client's own analytics and published with their permission.
        </p>
      </section>

      <section className="border-y border-line bg-sunken">
        <div className="frame band-tight grid gap-14 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-5">
            <Reveal>
              <p className="label pb-6">The problem</p>
              <p className="text-[1.0625rem] leading-[1.75] text-soft pretty">{study.problem}</p>
            </Reveal>
          </div>
          <div className="lg:col-span-6 lg:col-start-7">
            <Reveal delay={100}>
              <p className="label pb-6">The decision</p>
              <h2 className="font-display text-title pb-6">{study.decisionTitle}</h2>
              <p className="text-[1.0625rem] leading-[1.75] text-soft pretty">{study.decision}</p>
            </Reveal>
          </div>
        </div>
      </section>

      <section className="frame band-tight grid gap-14 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-5">
          <Reveal>
            <p className="label pb-6">What we built</p>
            <ul className="grid gap-3">
              {study.approach.map((item) => (
                <li key={item} className="flex gap-3 text-[0.9375rem] leading-relaxed text-soft">
                  <span className="mt-[11px] h-px w-3 shrink-0 bg-oxide" aria-hidden />
                  {item}
                </li>
              ))}
            </ul>
            <div className="pt-10">
              <p className="label pb-3">Services</p>
              <div className="flex flex-wrap gap-1.5">
                {study.services.map((service) => (
                  <span key={service} className="border border-line-strong px-2 py-1 text-[0.75rem] text-soft">
                    {service}
                  </span>
                ))}
              </div>
              <p className="pt-5 text-[0.8125rem] text-faint">
                {study.tier} engagement · {study.duration}
              </p>
            </div>
          </Reveal>
        </div>

        <div className="lg:col-span-6 lg:col-start-7">
          <Reveal delay={100}>
            <p className="label pb-6">Design notes</p>
            <div className="grid gap-8">
              {study.breakdown.map((item) => (
                <div key={item.title} className="border-t border-line pt-5">
                  <h3 className="font-display text-heading">{item.title}</h3>
                  <p className="pt-3 text-[0.9375rem] leading-[1.7] text-soft pretty">{item.body}</p>
                </div>
              ))}
            </div>
          </Reveal>
        </div>
      </section>

      <section className="border-t border-line">
        <div className="frame band-tight">
          <Reveal>
            <figure className="max-w-4xl">
              <blockquote className="font-display text-[clamp(1.375rem,1.1rem+1.4vw,2.25rem)] leading-[1.35] tracking-[-0.025em] pretty">
                “{study.testimonial.quote}”
              </blockquote>
              <figcaption className="flex flex-wrap items-baseline gap-x-3 pt-7">
                <span className="text-[0.9375rem] text-ink">{study.testimonial.name}</span>
                <span className="label">{study.testimonial.role}</span>
              </figcaption>
            </figure>
          </Reveal>

          <Reveal>
            <div className="flex flex-wrap items-center gap-4 pt-14">
              <ButtonLink href="/book" size="lg">
                Start your own
                <Arrow />
              </ButtonLink>
              <Link href="/work" className="link-wipe text-[0.9375rem] text-soft">
                All work
              </Link>
            </div>
          </Reveal>
        </div>
      </section>
    </article>
  );
}
