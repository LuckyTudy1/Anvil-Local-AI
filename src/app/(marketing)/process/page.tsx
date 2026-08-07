import type { Metadata } from "next";

import { Statement } from "@/components/marketing/statement";
import { Reveal } from "@/components/motion/reveal";
import { Arrow, ButtonLink } from "@/components/ui/button";
import { SectionHead } from "@/components/ui/primitives";
import { PROCESS } from "@/content/site";

export const metadata: Metadata = {
  title: "Process",
  description:
    "Seven stages from brief to launch. Five of them cost you nothing — you see the finished website before any money is discussed.",
};

export default function ProcessPage() {
  return (
    <>
      <div className="frame band-tight pt-[120px]">
        <Reveal>
          <SectionHead
            eyebrow="How we work"
            title={
              <>
                Seven stages.
                <br />
                Five of them free.
              </>
            }
            lede="The commercial position is stated at every step, so you always know exactly where you stand and what — if anything — you owe."
            className="max-w-3xl pb-4"
          />
        </Reveal>
      </div>

      <section className="frame band-tight">
        <ol className="border-t border-line">
          {PROCESS.map((stage, index) => (
            <Reveal key={stage.index} delay={index * 40}>
              <li className="grid gap-6 border-b border-line py-10 lg:grid-cols-12 lg:gap-8">
                <div className="lg:col-span-3">
                  <div className="flex items-baseline gap-4">
                    <span className="index-marker pt-1.5">{stage.index}</span>
                    <div>
                      <h2 className="font-display text-heading leading-none">{stage.name}</h2>
                      <p className="label pt-2.5">{stage.duration}</p>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-5">
                  <p className="text-[1.125rem] leading-snug text-ink">{stage.summary}</p>
                  <p className="max-w-[54ch] pt-4 text-[0.9375rem] leading-[1.7] text-soft pretty">
                    {stage.detail}
                  </p>
                </div>

                <div className="lg:col-span-4">
                  <p className="label pb-3">What you get</p>
                  <ul className="grid gap-2">
                    {stage.deliverables.map((item) => (
                      <li key={item} className="flex gap-3 text-[0.875rem] text-soft">
                        <span className="mt-[10px] h-px w-3 shrink-0 bg-line-strong" aria-hidden />
                        {item}
                      </li>
                    ))}
                  </ul>
                  <p
                    className={`pt-5 text-[0.8125rem] leading-relaxed ${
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
          <div className="flex flex-wrap items-center gap-4 pt-12">
            <ButtonLink href="/book" size="lg">
              Start with the brief
              <Arrow />
            </ButtonLink>
            <span className="text-[0.8125rem] text-faint">Ten minutes · No card required</span>
          </div>
        </Reveal>
      </section>

      <Statement />
    </>
  );
}
